# FermentScope

发酵食品微生物组分析助手是一个面向课程项目的本地网页应用。它以酸奶、泡菜等发酵食品为生活场景，使用微生物丰度表展示群落组成、Shannon 多样性、Bray-Curtis 距离和 PCoA 降维结果。

## 运行

项目只使用 Python 标准库，不需要安装第三方包：

```powershell
python app.py
```

然后打开 <http://127.0.0.1:8501>。如果系统没有 `python` 命令，请使用课程电脑已有的 Python 解释器运行 `app.py`。

## 输入格式

丰度表第一列为微生物名称，后续列为样品；数值应为非负丰度或测序计数。

```csv
microbe,Yogurt_1,Yogurt_2
Lactobacillus,4200,3900
Streptococcus,3300,3500
```

样品信息表第一列应为 `sample`，还可以包含 `group`、`food`、`temperature_c` 和 `fermentation_day` 等字段。

## 分析说明

- 相对丰度：按样品总量归一化为百分比；
- Shannon 指数：描述样品内部的丰富度与均匀度；
- Bray-Curtis 距离：比较两个样品的群落组成差异；
- PCoA：将样品间距离投影到二维平面，便于探索分组趋势。

这些结果用于教学和探索性分析，不用于食品安全判定、疾病诊断或临床决策。
