"""Small, explainable microbiome analysis routines for FermentScope."""

from __future__ import annotations

import csv
import io
import math


def _read_csv(text: str):
    rows = list(csv.reader(io.StringIO(text.strip())))
    if not rows or len(rows[0]) < 2:
        raise ValueError("CSV 至少需要一列名称和一列样品数据")
    return rows


def _float(value: str) -> float:
    try:
        number = float(value.strip())
    except (ValueError, AttributeError):
        raise ValueError(f"无法解析数值: {value!r}") from None
    if number < 0 or not math.isfinite(number):
        raise ValueError("丰度数据必须是非负有限数值")
    return number


def parse_abundance(text: str):
    rows = _read_csv(text)
    header = [cell.strip() for cell in rows[0]]
    samples = header[1:]
    if len(set(samples)) != len(samples) or any(not sample for sample in samples):
        raise ValueError("样品名称必须存在且不能重复")
    microbes = []
    values = []
    for row in rows[1:]:
        if not row or not any(cell.strip() for cell in row):
            continue
        if len(row) != len(header):
            raise ValueError("丰度表每一行的列数必须一致")
        microbes.append(row[0].strip())
        values.append([_float(cell) for cell in row[1:]])
    if not microbes:
        raise ValueError("丰度表中没有微生物记录")
    if len(set(microbes)) != len(microbes) or any(not microbe for microbe in microbes):
        raise ValueError("微生物名称必须存在且不能重复")
    empty_samples = [samples[index] for index in range(len(samples)) if sum(row[index] for row in values) == 0]
    if empty_samples:
        raise ValueError(f"以下样品总丰度为 0，无法分析: {', '.join(empty_samples)}")
    return samples, microbes, values


def parse_metadata(text: str, samples):
    if not text.strip():
        return {sample: {"group": "未分组"} for sample in samples}
    rows = _read_csv(text)
    header = [cell.strip() for cell in rows[0]]
    if header[0].lower() not in {"sample", "sample_id", "样品", "样品名"}:
        raise ValueError("metadata 第一列应为 sample")
    metadata = {}
    for row in rows[1:]:
        if not row or not any(cell.strip() for cell in row):
            continue
        if len(row) != len(header):
            raise ValueError("metadata 每一行的列数必须一致")
        metadata[row[0].strip()] = {
            key: value.strip() for key, value in zip(header[1:], row[1:])
        }
    missing = [sample for sample in samples if sample not in metadata]
    if missing:
        raise ValueError(f"metadata 缺少样品: {', '.join(missing)}")
    return metadata


def inspect_dataset(abundance_text: str, metadata_text: str, role="数据"):
    """Return a compact, user-facing quality report after strict parsing."""
    samples, microbes, values = parse_abundance(abundance_text)
    metadata = parse_metadata(metadata_text, samples)
    totals = [sum(row[index] for row in values) for index in range(len(samples))]
    batch_ids = {item.get("batch_id", "").strip() for item in metadata.values()
                 if item.get("batch_id", "").strip()}
    foods = sorted({item.get("food", "").strip() for item in metadata.values()
                    if item.get("food", "").strip()})
    checks = [
        {"level": "pass", "title": "丰度表结构有效", "detail": f"识别到 {len(samples)} 个样品、{len(microbes)} 个分类单元，数值均为非负数。"},
        {"level": "pass" if metadata_text.strip() else "notice", "title": "样品信息已匹配" if metadata_text.strip() else "未提供样品信息", "detail": "metadata 中的样品与丰度表完全对应。" if metadata_text.strip() else "仍可分析，但无法检查食品类型和独立批次。"},
    ]
    if role == "参考数据":
        checks.append({
            "level": "pass" if len(batch_ids) >= 3 else "notice",
            "title": f"识别到 {len(batch_ids)} 个独立参考批次" if batch_ids else "未识别独立参考批次",
            "detail": "达到探索性偏离提醒所需的最低批次数。" if len(batch_ids) >= 3 else "少于 3 个独立 batch_id，只比较距离，不判断相对偏离。",
        })
    return {
        "role": role,
        "sample_count": len(samples),
        "taxa_count": len(microbes),
        "metadata_present": bool(metadata_text.strip()),
        "batch_count": len(batch_ids),
        "foods": foods,
        "read_total_min": round(min(totals), 2),
        "read_total_max": round(max(totals), 2),
        "checks": checks,
    }


def inspect_compatibility(reference_abundance: str, reference_metadata: str,
                          target_abundance: str, target_metadata: str):
    """Check whether two parsed abundance matrices are reasonable to compare."""
    reference = inspect_dataset(reference_abundance, reference_metadata, "参考数据")
    target = inspect_dataset(target_abundance, target_metadata, "本次数据")
    _, ref_taxa, _ = parse_abundance(reference_abundance)
    _, target_taxa, _ = parse_abundance(target_abundance)
    overlap = set(ref_taxa) & set(target_taxa)
    union = set(ref_taxa) | set(target_taxa)
    overlap_ratio = len(overlap) / len(union) if union else 0
    food_overlap = (not reference["foods"] or not target["foods"] or
                    bool({item.casefold() for item in reference["foods"]} &
                         {item.casefold() for item in target["foods"]}))
    checks = reference["checks"] + target["checks"]
    checks.extend([
        {
            "level": "pass" if overlap_ratio >= 0.8 else ("notice" if overlap_ratio >= 0.5 else "warning"),
            "title": f"分类单元重合率 {overlap_ratio * 100:.0f}%",
            "detail": f"双方共有 {len(overlap)} 个分类单元，并集为 {len(union)} 个。建议使用相同分类层级和注释流程。",
        },
        {
            "level": "pass" if food_overlap else "warning",
            "title": "食品类型相符" if food_overlap else "食品类型不一致",
            "detail": "metadata 未发现食品类型冲突。" if food_overlap else "参考与本次数据的 food 字段不同，结果可能不适用。",
        },
    ])
    warning_count = sum(item["level"] == "warning" for item in checks)
    notice_count = sum(item["level"] == "notice" for item in checks)
    return {
        "status": "需复核" if warning_count else ("基本可比" if notice_count else "适合比较"),
        "warning_count": warning_count,
        "notice_count": notice_count,
        "taxa_overlap_ratio": round(overlap_ratio, 4),
        "reference": reference,
        "target": target,
        "checks": checks,
    }


def relative_abundance(values):
    sample_totals = [sum(values[row][col] for row in range(len(values))) for col in range(len(values[0]))]
    relative = []
    for row in values:
        relative.append([
            (value / sample_totals[col] * 100) if sample_totals[col] else 0
            for col, value in enumerate(row)
        ])
    return relative, sample_totals


def shannon(values):
    total = sum(values)
    if not total:
        return 0
    return -sum((value / total) * math.log(value / total) for value in values if value > 0)


def bray_curtis(left, right):
    denominator = sum(left) + sum(right)
    return sum(abs(a - b) for a, b in zip(left, right)) / denominator if denominator else 0


def pcoa(distance_matrix):
    """A compact classical MDS implementation for a 2D exploratory plot.

    It uses a Jacobi eigensolver instead of a numerical package. The result is
    intended for visualization and teaching, not clinical inference.
    """
    n = len(distance_matrix)
    if n == 1:
        return [[0.0, 0.0]], [0.0, 0.0]
    squared = [[distance_matrix[i][j] ** 2 for j in range(n)] for i in range(n)]
    row_mean = [sum(row) / n for row in squared]
    col_mean = [sum(squared[i][j] for i in range(n)) / n for j in range(n)]
    grand_mean = sum(row_mean) / n
    matrix = [[-0.5 * (squared[i][j] - row_mean[i] - col_mean[j] + grand_mean) for j in range(n)] for i in range(n)]
    eigenvalues, eigenvectors = _jacobi(matrix)
    order = sorted(range(n), key=lambda idx: eigenvalues[idx], reverse=True)
    selected = [idx for idx in order if eigenvalues[idx] > 1e-10][:2]
    while len(selected) < 2:
        selected.append(None)
    axes = [max(eigenvalues[idx], 0) if idx is not None else 0 for idx in selected]
    coordinates = []
    for point in range(n):
        coordinates.append([
            (_vector_component(eigenvectors, point, idx) * math.sqrt(axis)) if idx is not None else 0
            for idx, axis in zip(selected, axes)
        ])
    total = sum(value for value in eigenvalues if value > 0) or 1
    explained = [axis / total * 100 for axis in axes]
    return coordinates, explained


def _vector_component(vectors, point, component):
    return vectors[point][component]


def _jacobi(matrix, max_iter=100):
    n = len(matrix)
    vectors = [[1.0 if row == col else 0.0 for col in range(n)] for row in range(n)]
    values = [row[:] for row in matrix]
    for _ in range(max_iter):
        p, q = 0, 1
        maximum = 0
        for i in range(n):
            for j in range(i + 1, n):
                if abs(values[i][j]) > maximum:
                    maximum, p, q = abs(values[i][j]), i, j
        if maximum < 1e-10:
            break
        angle = 0.5 * math.atan2(2 * values[p][q], values[q][q] - values[p][p])
        cosine, sine = math.cos(angle), math.sin(angle)
        for i in range(n):
            if i not in (p, q):
                ip, iq = values[i][p], values[i][q]
                values[i][p] = values[p][i] = cosine * ip - sine * iq
                values[i][q] = values[q][i] = sine * ip + cosine * iq
        pp, qq, pq = values[p][p], values[q][q], values[p][q]
        values[p][p] = cosine * cosine * pp - 2 * sine * cosine * pq + sine * sine * qq
        values[q][q] = sine * sine * pp + 2 * sine * cosine * pq + cosine * cosine * qq
        values[p][q] = values[q][p] = 0
        for i in range(n):
            vip, viq = vectors[i][p], vectors[i][q]
            vectors[i][p] = cosine * vip - sine * viq
            vectors[i][q] = sine * vip + cosine * viq
    return [values[i][i] for i in range(n)], vectors


def analyze_dataset(abundance_text: str, metadata_text: str):
    samples, microbes, values = parse_abundance(abundance_text)
    metadata = parse_metadata(metadata_text, samples)
    relative, totals = relative_abundance(values)
    sample_stats = []
    for index, sample in enumerate(samples):
        sample_values = [values[row][index] for row in range(len(values))]
        sample_relative = [relative[row][index] for row in range(len(values))]
        sample_stats.append({
            "sample": sample,
            "group": metadata[sample].get("group", "未分组"),
            "shannon": round(shannon(sample_values), 4),
            "observed_taxa": sum(value > 0 for value in sample_values),
            "total_reads": round(totals[index], 2),
            "metadata": metadata[sample],
            "relative": {microbe: round(sample_relative[row], 4) for row, microbe in enumerate(microbes)},
        })

    distances = []
    for left in range(len(samples)):
        distances.append([
            bray_curtis([values[row][left] for row in range(len(values))], [values[row][right] for row in range(len(values))])
            for right in range(len(samples))
        ])
    coordinates, explained = pcoa(distances)
    pcoa_points = [
        {"sample": sample, "group": metadata[sample].get("group", "未分组"), "x": round(coordinates[index][0], 6), "y": round(coordinates[index][1], 6)}
        for index, sample in enumerate(samples)
    ]
    top_taxa = []
    for row, microbe in enumerate(microbes):
        mean = sum(relative[row]) / len(relative[row])
        top_taxa.append({"microbe": microbe, "mean_relative": round(mean, 4), "values": [round(value, 4) for value in relative[row]]})
    top_taxa.sort(key=lambda item: item["mean_relative"], reverse=True)
    return {
        "samples": samples,
        "microbes": microbes,
        "sample_stats": sample_stats,
        "top_taxa": top_taxa[:12],
        "pcoa": {"points": pcoa_points, "explained": [round(value, 2) for value in explained]},
        "distance_matrix": {"samples": samples, "values": [[round(value, 4) for value in row] for row in distances]},
        "summary": {
            "sample_count": len(samples),
            "microbe_count": len(microbes),
            "groups": sorted({metadata[sample].get("group", "未分组") for sample in samples}),
        },
    }


def compare_batches(reference_abundance: str, reference_metadata: str,
                    target_abundance: str, target_metadata: str):
    """Compare target samples with a reference profile without asserting safety."""
    ref_samples, ref_taxa, ref_values = parse_abundance(reference_abundance)
    ref_meta = parse_metadata(reference_metadata, ref_samples)
    target_samples, target_taxa, target_values = parse_abundance(target_abundance)
    target_meta = parse_metadata(target_metadata, target_samples)

    taxa = sorted(set(ref_taxa) | set(target_taxa))
    ref_index = {taxon: index for index, taxon in enumerate(ref_taxa)}
    target_index = {taxon: index for index, taxon in enumerate(target_taxa)}

    def profiles(samples, values, index):
        rows = []
        for sample_index, _sample in enumerate(samples):
            vector = [values[index[taxon]][sample_index] if taxon in index else 0 for taxon in taxa]
            total = sum(vector)
            rows.append([value / total * 100 for value in vector])
        return rows

    ref_profiles = profiles(ref_samples, ref_values, ref_index)
    target_profiles = profiles(target_samples, target_values, target_index)
    centroid = [sum(profile[index] for profile in ref_profiles) / len(ref_profiles) for index in range(len(taxa))]
    centroid_total = sum(centroid)
    centroid = [value / centroid_total * 100 for value in centroid] if centroid_total else centroid

    batch_ids = sorted({meta.get("batch_id", "").strip() for meta in ref_meta.values() if meta.get("batch_id", "").strip()})
    independent_batches = len(batch_ids)
    reference_foods = {meta.get("food", "").strip().casefold() for meta in ref_meta.values() if meta.get("food", "").strip()}
    target_foods = {meta.get("food", "").strip().casefold() for meta in target_meta.values() if meta.get("food", "").strip()}
    food_mismatch = bool(reference_foods and target_foods and not reference_foods.intersection(target_foods))

    baseline_distances = []
    if independent_batches >= 3:
        batch_profiles = []
        for batch_id in batch_ids:
            members = [ref_profiles[index] for index, sample in enumerate(ref_samples)
                       if ref_meta[sample].get("batch_id", "").strip() == batch_id]
            batch_profiles.append([sum(profile[index] for profile in members) / len(members) for index in range(len(taxa))])
        for index, profile in enumerate(batch_profiles):
            others = [item for other_index, item in enumerate(batch_profiles) if other_index != index]
            other_centroid = [sum(item[taxon_index] for item in others) / len(others) for taxon_index in range(len(taxa))]
            baseline_distances.append(bray_curtis(profile, other_centroid))
        baseline_distances.sort()

    comparisons = []
    for sample, profile in zip(target_samples, target_profiles):
        distance = bray_curtis(profile, centroid)
        status = "参考不足，暂不判断"
        if baseline_distances:
            median = baseline_distances[len(baseline_distances) // 2]
            deviations = sorted(abs(item - median) for item in baseline_distances)
            mad = deviations[len(deviations) // 2] or 0.02
            if distance <= median + 2 * mad:
                status = "接近所选参考"
            elif distance <= median + 4 * mad:
                status = "部分偏离，建议复核"
            else:
                status = "明显偏离，建议复核"
        deltas = [{"taxon": taxon, "target_percent": round(profile[index], 4),
                   "reference_percent": round(centroid[index], 4),
                   "difference_pp": round(profile[index] - centroid[index], 4)}
                  for index, taxon in enumerate(taxa)]
        deltas.sort(key=lambda item: abs(item["difference_pp"]), reverse=True)
        comparisons.append({
            "sample": sample,
            "group": target_meta[sample].get("group", "未分组"),
            "bray_curtis_to_reference_mean": round(distance, 4),
            "relative_status": status,
            "shannon": round(shannon(profile), 4),
            "reference_shannon_mean": round(sum(shannon(item) for item in ref_profiles) / len(ref_profiles), 4),
            "largest_differences": deltas[:8],
        })

    compatibility = inspect_compatibility(reference_abundance, reference_metadata,
                                          target_abundance, target_metadata)
    return {
        "reference_sample_count": len(ref_samples),
        "target_sample_count": len(target_samples),
        "taxa_count": len(taxa),
        "independent_reference_batches": independent_batches,
        "reference_profile": [{"taxon": taxon, "mean_percent": round(centroid[index], 4)}
                              for index, taxon in enumerate(taxa)],
        "comparisons": comparisons,
        "compatibility": compatibility,
        "warnings": [
            "结果表示与所选参考群落组成的相对差异，不是食品安全、质量合格或异常诊断。",
            "参考数据不足 3 个独立批次，无法估计可靠的批次间变异范围；结果仅用于探索。"
            if independent_batches < 3 else
            "已识别至少 3 个独立参考批次，但当前版本未建立经验证的异常阈值；请结合实验设计解读。",
            "参考与待比较样品的 food 元数据不一致，比较可能不适用。" if food_mismatch else "",
        ],
        "method": "各样品按总丰度归一化为相对丰度；计算待比较样品与参考样品平均组成之间的 Bray-Curtis 距离，以及分类单元相对丰度差（百分点）。",
        "status_method": "当参考中至少有 3 个独立 batch_id 时，以各历史批次到其余批次均值的距离分布（中位数与 MAD）生成探索性相对偏离提示；否则不判断。",
    }
