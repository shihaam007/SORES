// ILLUSTRATIVE DATA ONLY. These papers and authors are invented to show the results layout
// until AI search exists (Phase 3). The UI always labels them as example results.

export interface Paper {
  id: number;
  title: string;
  authors: string;
  year: number;
  summary: string;
  findings: string[];
  citations: number;
  /** The passage in the paper that supports the summary. */
  quote: string;
}

export interface AnswerPart {
  text: string;
  /** Paper id this sentence is cited to. */
  cite?: number;
}

export const SAMPLE_PAPERS: Paper[] = [
  {
    id: 1,
    title: "Drought shocks and school enrolment among pastoralist households in the Horn of Africa",
    authors: "A. Hassan, M. Ali",
    year: 2021,
    summary:
      "Household panel data show that enrolment falls sharply in the year after a severe drought, especially for older children.",
    findings: [
      "Enrolment dropped 18% after severe droughts",
      "Children aged 12–15 most affected",
      "Effects persisted for two school years",
    ],
    citations: 48,
    quote:
      "In the twelve months following a severe drought, enrolment among pastoralist households fell by 18 percent, with the largest declines among children aged 12 to 15.",
  },
  {
    id: 2,
    title: "Water scarcity, child labour and education: evidence from northern Somalia",
    authors: "F. Warsame, J. Okello",
    year: 2019,
    summary:
      "When water sources dry up, children spend more time fetching water and herding, which crowds out school attendance.",
    findings: [
      "Water collection time doubled during drought",
      "Girls carried most of the extra workload",
      "Attendance fell most where wells were over 5 km away",
    ],
    citations: 31,
    quote:
      "Time spent collecting water roughly doubled during drought months, and this burden fell disproportionately on girls, whose attendance declined accordingly.",
  },
  {
    id: 3,
    title: "School feeding programmes as a buffer against climate shocks",
    authors: "L. Ahmed, R. Mensah",
    year: 2022,
    summary:
      "Schools that offered daily meals kept attendance close to normal during drought, suggesting feeding programmes reduce dropout.",
    findings: [
      "Attendance stayed within 5% of baseline at schools with meals",
      "Strongest effect for the poorest households",
      "Low cost per student retained",
    ],
    citations: 22,
    quote:
      "Schools providing a daily meal maintained attendance within five percent of pre-drought levels, whereas comparison schools saw declines of up to twenty percent.",
  },
  {
    id: 4,
    title: "Displacement and learning loss in East African camps for internally displaced people",
    authors: "H. Yusuf, K. Njoroge",
    year: 2020,
    summary:
      "Families displaced by drought often lose access to school entirely; children in camps showed large gaps in reading and maths.",
    findings: [
      "1 in 3 displaced children out of school",
      "Average loss of one grade level in reading",
      "Temporary learning spaces narrowed the gap",
    ],
    citations: 57,
    quote:
      "One in three displaced children was not enrolled in any form of schooling, and those who were lagged roughly one grade level behind in reading.",
  },
];

export const SAMPLE_ANSWER: AnswerPart[] = [
  { text: "Drought reduces school attendance for Somali children through several channels. " },
  { text: "Enrolment drops sharply in the year after a severe drought, most of all for older children", cite: 1 },
  { text: ", partly because children are pulled into fetching water and herding — a burden that falls mostly on girls", cite: 2 },
  { text: ". Families who are displaced often lose access to school altogether", cite: 4 },
  { text: ". Daily school meals appear to protect attendance during droughts", cite: 3 },
  { text: ", making them one of the more promising responses." },
];
