"""
The sections of Chapters 1-5 (spec FR-010). Every chapter is a fixed list of named sections, so a
student can edit or regenerate one section without touching the rest.

Titles are given in the thesis language (en / so / ar). `guide` tells the writer what belongs in the
section; `words` is the target length for a bachelor thesis, scaled by LEVEL_SCALE for other levels.
"""

LEVEL_SCALE = {"diploma": 0.7, "bachelor": 1.0, "master": 1.4, "phd": 1.8}

CHAPTER_TITLES = {
    1: {"en": "Introduction", "so": "Hordhac", "ar": "المقدمة"},
    2: {"en": "Literature Review", "so": "Dib-u-eegista Qoraallada", "ar": "الإطار النظري والدراسات السابقة"},
    3: {"en": "Research Methodology", "so": "Habka Cilmi-baarista", "ar": "منهجية البحث"},
    4: {"en": "Data Analysis, Presentation and Interpretation", "so": "Falanqaynta iyo Soo-bandhigga Xogta",
        "ar": "تحليل البيانات وعرض النتائج"},
    5: {"en": "Summary, Conclusions and Recommendations", "so": "Soo-koobid, Gunaanad iyo Talooyin",
        "ar": "الخلاصة والاستنتاجات والتوصيات"},
}


def _s(key, en, so, ar, words, guide):
    return {"key": key, "titles": {"en": en, "so": so, "ar": ar}, "words": words, "guide": guide}


SECTIONS = {
    1: [
        _s("background", "Background of the Study", "Asalka Daraasadda", "خلفية الدراسة", 700,
           "Move from the global or regional picture to the local setting of the study and the topic itself. "
           "Explain why the topic matters now. No statistics or sources yet: where a figure or source is needed, "
           "leave a marker for the student."),
        _s("problem", "Statement of the Problem", "Bayaanka Dhibaatada", "مشكلة الدراسة", 400,
           "State the specific problem: what is happening, where, who is affected, what is not known, and what "
           "happens if it is not studied. End with one clear sentence of the problem."),
        _s("objectives", "Objectives of the Study", "Ujeeddooyinka Daraasadda", "أهداف الدراسة", 200,
           "One general objective, then three or four specific, measurable objectives as a numbered list, each "
           "starting with a verb (to assess, to determine, to examine ...)."),
        _s("questions", "Research Questions", "Su'aalaha Cilmi-baarista", "أسئلة الدراسة", 150,
           "One research question for each specific objective, in the same order, as a numbered list. Add "
           "hypotheses only if the study design is quantitative and the student asked for them."),
        _s("significance", "Significance of the Study", "Muhiimadda Daraasadda", "أهمية الدراسة", 300,
           "Who benefits from the findings and how: policy makers, practitioners, the community, future researchers."),
        _s("scope", "Scope of the Study", "Baaxadda Daraasadda", "حدود الدراسة", 200,
           "Content scope (what is and is not covered), geographical scope (study area) and time scope."),
        _s("limitations", "Limitations of the Study", "Xaddidaadaha Daraasadda", "محددات الدراسة", 200,
           "Likely limitations (access, time, self-reported answers, sample) and how the study reduces each one."),
        _s("definitions", "Definition of Key Terms", "Qeexitaannada Ereyada Muhiimka ah", "تعريف المصطلحات", 200,
           "Short operational definitions of the key terms in the title, as used in this study, as a list."),
    ],
    2: [
        _s("introduction", "Introduction", "Hordhac", "مقدمة", 150, "What the chapter covers and in what order."),
        _s("theoretical", "Theoretical Framework", "Qaab-dhismeedka Aragtiyeed", "الإطار النظري", 600,
           "The theory or theories the study rests on, and how they explain the relationships in the title."),
        _s("empirical", "Empirical Review", "Dib-u-eegista Daraasadihii Hore", "الدراسات السابقة", 1500,
           "Earlier studies, organised by the specific objectives: what each found, where and how."),
        _s("conceptual", "Conceptual Framework", "Qaab-dhismeedka Fikradeed", "الإطار المفاهيمي", 300,
           "The independent, dependent and any intervening variables and how they are expected to relate."),
        _s("gap", "Research Gap", "Farqiga Cilmiga", "الفجوة البحثية", 300,
           "What the reviewed studies have not covered that this study will."),
        _s("summary", "Summary", "Soo-koobid", "الخلاصة", 200, "A short summary of the chapter."),
    ],
    3: [
        _s("introduction", "Introduction", "Hordhac", "مقدمة", 120, "What the chapter covers."),
        _s("design", "Research Design", "Naqshadda Cilmi-baarista", "تصميم البحث", 300,
           "The design (e.g. descriptive, cross-sectional, correlational) and why it fits the objectives."),
        _s("area", "Study Area", "Goobta Daraasadda", "مجتمع ومكان الدراسة", 200, "Where the study takes place."),
        _s("population", "Target Population", "Bulshada Daraasadda", "مجتمع الدراسة", 200,
           "Who the study is about and how many they are (only figures the student gave)."),
        _s("sampling", "Sample Size and Sampling Procedure", "Tirada Muunadda iyo Habka Xulashada",
           "العينة وطريقة اختيارها", 400, "How the sample size is calculated and how respondents are selected."),
        _s("instruments", "Data Collection Instruments", "Qalabka Xog-ururinta", "أدوات جمع البيانات", 300,
           "The questionnaire or other instruments and what each part measures."),
        _s("validity", "Validity and Reliability", "Saxnaanta iyo Isku-halaynta", "الصدق والثبات", 300,
           "How validity and reliability will be checked (pilot study, expert review, Cronbach's alpha)."),
        _s("procedure", "Data Collection Procedure", "Habka Xog-ururinta", "إجراءات جمع البيانات", 200,
           "The steps of collecting the data."),
        _s("analysis", "Data Analysis", "Falanqaynta Xogta", "تحليل البيانات", 300,
           "How the data will be analysed for each objective."),
        _s("ethics", "Ethical Considerations", "Tixgelinta Anshaxa", "الاعتبارات الأخلاقية", 200,
           "Consent, confidentiality, permission and voluntary participation."),
    ],
    4: [
        _s("introduction", "Introduction", "Hordhac", "مقدمة", 120, "What the chapter presents."),
        _s("response", "Response Rate", "Heerka Jawaabta", "معدل الاستجابة", 150, "From the computed results only."),
        _s("demographics", "Demographic Characteristics", "Sifooyinka Jawaab-bixiyeyaasha", "الخصائص الديموغرافية",
           400, "From the computed results only."),
        _s("findings", "Findings by Objective", "Natiijooyinka Ujeeddo kasta", "النتائج حسب الأهداف", 1500,
           "From the computed results only, objective by objective."),
        _s("discussion", "Discussion of Findings", "Doodda Natiijooyinka", "مناقشة النتائج", 800,
           "How the findings compare with the reviewed literature."),
    ],
    5: [
        _s("introduction", "Introduction", "Hordhac", "مقدمة", 120, "What the chapter covers."),
        _s("summary", "Summary of Findings", "Soo-koobidda Natiijooyinka", "ملخص النتائج", 500,
           "The main findings for each objective."),
        _s("conclusions", "Conclusions", "Gunaanad", "الاستنتاجات", 400, "What the findings mean."),
        _s("recommendations", "Recommendations", "Talooyin", "التوصيات", 400,
           "Practical recommendations that follow from the findings."),
        _s("further", "Suggestions for Further Research", "Talooyin Cilmi-baaris Dambe", "مقترحات لبحوث مستقبلية",
           200, "Topics for future studies."),
    ],
}


def sections(number):
    return SECTIONS[number]


def keys(number):
    return [s["key"] for s in SECTIONS[number]]


def section(number, key):
    for s in SECTIONS[number]:
        if s["key"] == key:
            return s
    return None


def title(spec, language):
    return spec["titles"].get(language) or spec["titles"]["en"]


def chapter_title(number, language):
    return CHAPTER_TITLES[number].get(language) or CHAPTER_TITLES[number]["en"]


def target_words(spec, level):
    return int(round(spec["words"] * LEVEL_SCALE.get(level, 1.0), -1))
