# FermentScope｜发酵食品微生物组参考与批次对比助手

FermentScope 是一个面向食品微生物实验室和课程教学的本地 Web 应用。它接收已经完成分类注释的微生物丰度表，把待测发酵批次与公开研究或实验室历史批次进行比较，输出群落组成、多样性、样品距离和主要菌群变化。

项目主体属于生物信息学：处理的是微生物组分类丰度矩阵，核心方法包括相对丰度标准化、Shannon α 多样性、Bray-Curtis β 差异和 PCoA 降维。它不处理原始 FASTQ，也不把统计偏离解释为食品安全结论。

## 可完成的流程

1. 选择参考数据：内置 MGnify 泡菜研究，或上传实验室历史丰度表与 metadata；
2. 上传待测批次，或载入内置演示批次；
3. 查看待测批次的主要菌群、Shannon 指数、PCoA 和样品明细；
4. 查看待测样品到参考平均组成的 Bray-Curtis 距离及变化最大的分类单元；
5. 导出包含输入来源、分析结果、方法与限制说明的 JSON 报告。

移动端界面采用四个独立页面：

- 首页：说明项目用途和操作流程；
- 数据：分别上传历史参考数据与本次待测数据，并可下载 CSV 模板；
- 分析：显示多样性、群落距离、主要变化和详细图表；
- 报告：在应用内预览可阅读报告，并通过浏览器打印功能保存为 PDF。JSON 仅作为原始结果的附加下载格式。

首次访问时会显示四步弹窗引导。完成或跳过后，浏览器会在本机记录已读状态，不再自动弹出；用户仍可点击顶部的 `?` 重新查看。

当历史参考包含至少 3 个不同的 `batch_id` 时，系统根据历史批次距离分布的中位数与 MAD 给出“接近参考 / 部分偏离 / 明显偏离”的探索性提示。参考不足时明确显示“参考不足，暂不判断”。该提示不是经过验证的质量或安全阈值。

## 运行

项目只使用 Python 标准库，推荐 Python 3.10 或更高版本。

```powershell
python app.py
```

也可以双击 `run.bat`。浏览器打开 <http://127.0.0.1:8501>。

快速演示有两种：

- 权威数据路径：依次点击“载入 MGnify 泡菜研究”“载入一个演示批次”“开始对比”，用于展示论文参考，但因它不是独立批次而不下偏离结论；
- 完整提醒路径：依次点击“载入三批次实验室演示（合成）”“载入一个演示批次”“开始对比”，用于演示相对偏离提示。合成数据不冒充真实实验。

## 数据格式

丰度表第一列为分类单元名称，后续列为样品，数值为非负计数或丰度：

```csv
microbe,Batch_A1,Batch_A2
Lactobacillus,4200,3900
Leuconostoc,850,930
```

metadata 第一列为 `sample`，建议包含 `group`、`food`、`batch_id` 和 `fermentation_day`。详细规则见 [`docs/DATA_FORMAT.md`](docs/DATA_FORMAT.md)。比较双方应使用相同分类层级和一致的生物信息学处理流程。

## 内置公开参考

- MGnify study: [MGYS00000276](https://www.ebi.ac.uk/metagenomics/studies/MGYS00000276)
- ENA BioProject: `PRJNA50815`（secondary accession `SRP003198`）
- Jung JY et al. *Metagenomic analysis of kimchi, a traditional Korean fermented food.* Applied and Environmental Microbiology, 2011. DOI: [10.1128/AEM.02157-10](https://doi.org/10.1128/AEM.02157-10)
- 原始文件地址、转换过程与数据出处见 [`data/SOURCE_NOTES.md`](data/SOURCE_NOTES.md)

内置数据是 10 个发酵时间点组成的一条时间序列，不是多个独立生产批次。因此它适合展示参考轨迹和验证流程，但不能建立普遍“正常范围”、异常阈值或食品安全标准。

## 算法与解释

- 相对丰度：每个样品内归一化为百分比；
- Shannon 指数：描述样品内部丰富度与均匀度；
- Bray-Curtis：比较两份群落组成，0 表示完全相同，1 表示完全不同；
- PCoA：把样品距离投影到二维平面，用于探索分组与趋势；
- 相对偏离提示：仅在参考含至少 3 个独立 `batch_id` 时启用，采用历史批次留一距离的中位数与 MAD，属于探索性规则。

## 测试

```powershell
python -m unittest discover -s tests -v
```

测试覆盖正常分析、批次比较、缺失 metadata、非法数值、全零样品和参考不足等情况。

## 项目结构

```text
app.py                 本地 HTTP 服务和 API
bioanalysis.py         微生物组分析与批次比较算法
static/                手机优先的前端页面
data/                  公开数据、演示数据与来源说明
docs/DATA_FORMAT.md     输入格式说明
tests/                 自动化测试
run.bat                Windows 启动脚本
```

## 适用边界

本项目用于课程、科研探索与实验室数据整理，不用于食品安全合格判定、临床诊断或生产放行。测序平台、引物、注释数据库、分类层级、测序深度和批次效应都会影响比较结果，正式研究中应使用一致流程并由专业人员结合实验设计解读。
