import unittest

from bioanalysis import analyze_dataset, compare_batches, inspect_compatibility


ABUNDANCE = """microbe,R1,R2,R3
Lactobacillus,90,80,85
Leuconostoc,10,20,15
"""
METADATA = """sample,group,food,batch_id
R1,history,Kimchi,B1
R2,history,Kimchi,B2
R3,history,Kimchi,B3
"""
TARGET = """microbe,T1
Lactobacillus,40
Leuconostoc,60
"""
TARGET_METADATA = """sample,group,food,batch_id
T1,test,Kimchi,T1
"""


class AnalysisTests(unittest.TestCase):
    def test_analysis_summary(self):
        result = analyze_dataset(ABUNDANCE, METADATA)
        self.assertEqual(result["summary"]["sample_count"], 3)
        self.assertEqual(result["summary"]["microbe_count"], 2)

    def test_comparison_with_independent_batches(self):
        result = compare_batches(ABUNDANCE, METADATA, TARGET, TARGET_METADATA)
        self.assertEqual(result["independent_reference_batches"], 3)
        self.assertEqual(result["comparisons"][0]["sample"], "T1")
        self.assertNotEqual(result["comparisons"][0]["relative_status"], "参考不足，暂不判断")

    def test_missing_metadata_sample(self):
        with self.assertRaisesRegex(ValueError, "metadata 缺少样品"):
            analyze_dataset(ABUNDANCE, "sample,group\nR1,x")

    def test_zero_total_rejected(self):
        with self.assertRaisesRegex(ValueError, "总丰度为 0"):
            analyze_dataset("microbe,S1\nA,0", "")

    def test_bad_number_rejected(self):
        with self.assertRaisesRegex(ValueError, "无法解析数值"):
            analyze_dataset("microbe,S1\nA,nope", "")

    def test_insufficient_reference_does_not_classify(self):
        result = compare_batches("microbe,R1\nA,5", "sample,food\nR1,Kimchi", "microbe,T1\nA,5", "")
        self.assertEqual(result["comparisons"][0]["relative_status"], "参考不足，暂不判断")

    def test_preflight_reports_compatible_data(self):
        result = inspect_compatibility(ABUNDANCE, METADATA, TARGET, TARGET_METADATA)
        self.assertEqual(result["status"], "适合比较")
        self.assertEqual(result["taxa_overlap_ratio"], 1.0)

    def test_preflight_flags_low_taxa_overlap(self):
        unrelated = "microbe,T1\nAcetobacter,5\nYeast,5"
        result = inspect_compatibility(ABUNDANCE, METADATA, unrelated, "")
        self.assertEqual(result["status"], "需复核")
        self.assertEqual(result["warning_count"], 1)


if __name__ == "__main__":
    unittest.main()
