# 数据格式

## 丰度表（必需）

CSV 第一列是分类单元名称，后续每列是一份样品。数值可以是测序计数或丰度，但必须为非负有限数值，且每份样品总和不能为 0。

```csv
microbe,Batch_01_A,Batch_01_B
Lactobacillus,4200,3900
Leuconostoc,850,930
```

参考表与待测表的分类单元不必完全一致；系统会取并集，缺失的分类单元按 0 处理。实际比较时应保证两者使用相同的分类层级和注释流程。

## 样品信息表（推荐）

第一列必须为 `sample` 或 `sample_id`，且样品名与丰度表完全一致。可用字段：

- `group`：显示分组；
- `food`：食品类型，用于检查参考和待测样品是否匹配；
- `batch_id`：独立生产或实验批次。参考数据至少需要 3 个不同的 `batch_id`，系统才会给出探索性相对偏离提示；
- `fermentation_day`：发酵天数；
- 其他温度、盐度、pH 等字段会保留在结果中。

```csv
sample,group,food,batch_id,fermentation_day
Batch_01_A,history,Kimchi,Batch_01,7
Batch_01_B,history,Kimchi,Batch_01,7
```
