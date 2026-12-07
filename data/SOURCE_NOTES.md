# 官方参考数据说明

## MGnify / ENA 泡菜发酵时间序列

- MGnify study accession: `MGYS00000276`
- Study name: *Kimchi metagenome*
- ENA BioProject: `PRJNA50815`
- ENA secondary accession: `SRP003198`
- MGnify study page: <https://www.ebi.ac.uk/metagenomics/studies/MGYS00000276>
- Official taxonomy file: <https://www.ebi.ac.uk/metagenomics/api/v1/studies/MGYS00000276/pipelines/1.0/file/SRP003198_phylum_taxonomy_abundances_v1.0.tsv>
- Citation: Jung JY, Lee SH, Kim JM, Park MS, Bae JW, Hahn Y, Madsen EL, Jeon CO. *Metagenomic analysis of kimchi, a traditional Korean fermented food.* Applied and Environmental Microbiology. 2011;77(7):2264-2274. DOI: `10.1128/AEM.02157-10`. PubMed: <https://pubmed.ncbi.nlm.nih.gov/21317261/>

The downloaded official file contains ten samples collected at fermentation days 1, 7, 13, 16, 18, 21, 23, 25, 27 and 29. `mgnify_kimchi_abundance.csv` is a transparent adaptation of the official **phylum-level** table to the CSV format accepted by FermentScope. `mgnify_kimchi_metadata.csv` maps the sample identifiers to the fermentation day described by the MGnify sample records and adds an application-level phase label (`Early`, `Middle`, `Late`) for exploratory grouping; those phase labels are not official clinical categories.

## Interpretation boundary

This is one published fermentation time series, not a collection of independent production batches. It is suitable for demonstrating a reference trajectory and testing the application workflow. It must not be used as a universal normal range, food-safety threshold, or clinical reference. The app's future anomaly message should therefore say “deviates from this selected reference” rather than “unsafe” or “abnormal food”.
