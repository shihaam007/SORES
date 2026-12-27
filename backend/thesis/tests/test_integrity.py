"""Citation integrity (thesis/agents/integrity.py): unknown citations removed, references from metadata."""

from thesis.agents import integrity
from thesis.models import SourcePaper

from .base import ThesisBase


class IntegrityTests(ThesisBase):
    def setUp(self):
        super().setUp()
        self.thesis = self.new_thesis()
        self.p1 = SourcePaper.objects.create(thesis=self.thesis, number=1, source="openalex", source_id="W1",
                                             doi="10.1/a", title="Malaria knowledge among mothers",
                                             authors=["Amina Hassan", "Ali Omar"], year=2021, venue="Malaria Journal")
        self.p2 = SourcePaper.objects.create(thesis=self.thesis, number=2, source="crossref", source_id="10.1/b",
                                             doi="10.1/b", title="Bed nets", authors=["Zahra Ahmed", "B Cole",
                                                                                      "C Dahir", "D Elmi"],
                                             year=2019, venue="BMC Public Health")
        self.p3 = SourcePaper.objects.create(thesis=self.thesis, number=3, source="crossref", source_id="10.1/c",
                                             doi="10.1/c", title="Excluded", authors=["X Y"], year=2018,
                                             included=False)

    def test_clean_and_count_citations(self):
        self.assertEqual(integrity.clean_citations("A [1][7]. B [2-4].", {1, 2, 3}), "A [1]. B [2][3].")
        self.assertEqual(integrity.cited_numbers("x [1, 3] y [5-7]"), [1, 3, 5, 6, 7])

    def test_reference_list_only_cited_included_papers(self):
        sections = [{"body_markdown": "Mothers know [2]. Nets help [1]. Old [3]. Fake [9]."}]
        refs = integrity.references_for(self.thesis, [sections])
        self.assertEqual([r["number"] for r in refs], [2, 1])  # APA: alphabetical (Ahmed, Hassan)
        self.thesis.citation_style = "ieee"
        refs = integrity.references_for(self.thesis, [sections])
        self.assertEqual([r["number"] for r in refs], [1, 2])

    def test_formats(self):
        self.assertEqual(integrity.reference(self.p1, "apa7"),
                         "Hassan, A., & Omar, A. (2021). Malaria knowledge among mothers. Malaria Journal. "
                         "https://doi.org/10.1/a")
        self.assertEqual(integrity.reference(self.p1, "harvard"),
                         "Hassan, A. and Omar, A. (2021) 'Malaria knowledge among mothers', Malaria Journal. "
                         "Available at: https://doi.org/10.1/a.")
        self.assertTrue(integrity.reference(self.p2, "harvard").startswith("Ahmed, Z. et al. (2019)"))
        self.assertEqual(integrity.reference(self.p1, "ieee"),
                         '[1] A. Hassan and A. Omar, "Malaria knowledge among mothers," Malaria Journal, 2021, doi: 10.1/a.')
        self.assertEqual(integrity.in_text(self.p1, "apa7"), "(Hassan & Omar, 2021)")
        self.assertEqual(integrity.in_text(self.p1, "harvard"), "(Hassan and Omar, 2021)")
        self.assertEqual(integrity.in_text(self.p2, "apa7"), "(Ahmed et al., 2019)")
        self.assertEqual(integrity.in_text(self.p2, "ieee"), "[2]")
