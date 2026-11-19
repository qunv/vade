import { grammarLessonSearchText } from "./lessons";

export type GrammarLevel = "A1" | "A2" | "B1" | "B2" | "C1" | "C2";

export const GRAMMAR_LEVELS: readonly GrammarLevel[] = Object.freeze(["A1", "A2", "B1", "B2", "C1", "C2"] as const);

export interface GrammarTopicEntry {
  readonly id: string;
  readonly title: string;
  readonly level: GrammarLevel;
  readonly summary: string;
  readonly pattern: string;
}

export interface GrammarSection {
  readonly id: string;
  readonly title: string;
  readonly descriptionKey: string;
  readonly topics: readonly GrammarTopicEntry[];
}

export interface GrammarTopic extends GrammarTopicEntry {
  readonly sectionId: string;
  readonly sectionTitle: string;
}

export interface GrammarSubgroup {
  readonly id: string;
  readonly titleKey: string;
  readonly topicIds: readonly string[];
}

export interface GrammarGroup {
  readonly id: string;
  readonly titleKey: string;
  readonly descriptionKey: string;
  readonly subgroups: readonly GrammarSubgroup[];
}

export interface GrammarCatalogStats {
  readonly topics: number;
  readonly sections: number;
  readonly levels: number;
  readonly byLevel: Readonly<Record<string, number>>;
}

export interface GrammarTopicFilter {
  readonly query?: string;
  readonly level?: string;
  readonly sectionId?: string;
}

const section = (id: string, title: string, descriptionKey: string, topics: GrammarTopicEntry[]): GrammarSection =>
  Object.freeze({
    id,
    title,
    descriptionKey,
    topics: Object.freeze(topics.map((topic) => Object.freeze(topic))),
  });

const topic = (id: string, title: string, level: GrammarLevel, summary: string, pattern = ""): GrammarTopicEntry => ({
  id,
  title,
  level,
  summary,
  pattern,
});

export const GRAMMAR_SECTIONS: readonly GrammarSection[] = Object.freeze([
  section("foundations", "Sentence foundations", "grammar.section.foundations", [
    topic(
      "basic-word-order",
      "Basic word order",
      "A1",
      "Build neutral English clauses with subject, verb and object/complement.",
      "S + V + O/C",
    ),
    topic(
      "subject-predicate",
      "Subjects and predicates",
      "A1",
      "Identify who or what a clause is about and what is said about it.",
    ),
    topic("statements", "Statements", "A1", "Form affirmative declarative sentences in common patterns."),
    topic(
      "negation",
      "Negation",
      "A1",
      "Make clauses negative with be, auxiliaries and do-support.",
      "not / don’t / isn’t",
    ),
    topic(
      "yes-no-questions",
      "Yes/no questions",
      "A1",
      "Invert auxiliaries or use do-support to ask closed questions.",
    ),
    topic("wh-questions", "Wh- questions", "A1", "Ask for people, things, places, reasons, ways and quantities."),
    topic(
      "question-tags",
      "Question tags",
      "B1",
      "Add short confirmation questions that match polarity and auxiliary choice.",
    ),
    topic("imperatives", "Imperatives", "A1", "Give instructions, requests and warnings with the base verb."),
    topic(
      "exclamatives",
      "Exclamatives",
      "B1",
      "Express strong reactions with what, how and emphatic clause patterns.",
    ),
  ]),
  section("nouns", "Nouns & noun phrases", "grammar.section.nouns", [
    topic(
      "countable-uncountable",
      "Countable and uncountable nouns",
      "A1",
      "Choose articles, quantifiers and number marking based on noun countability.",
    ),
    topic(
      "singular-plural",
      "Singular and plural nouns",
      "A1",
      "Use regular and irregular plural forms and agreement.",
    ),
    topic(
      "possessive-nouns",
      "Possessive nouns",
      "A1",
      "Express ownership and relationships with ’s, s’ and of-phrases.",
    ),
    topic(
      "compound-nouns",
      "Compound nouns",
      "A2",
      "Combine nouns and modifiers into stable noun units such as bus stop and credit card.",
    ),
    topic(
      "noun-modifiers",
      "Nouns as modifiers",
      "B1",
      "Use a noun before another noun to classify type, purpose or content.",
    ),
    topic(
      "complex-noun-phrases",
      "Complex noun phrases",
      "B2",
      "Build information-dense noun phrases with determiners, modifiers and complements.",
    ),
    topic(
      "apposition",
      "Apposition",
      "B2",
      "Place two noun phrases side by side when they refer to the same person or thing.",
    ),
  ]),
  section("determiners", "Articles & determiners", "grammar.section.determiners", [
    topic("indefinite-articles", "A / an", "A1", "Introduce one non-specific singular countable noun."),
    topic("definite-article", "The", "A1", "Mark nouns whose reference is identifiable in the situation or discourse."),
    topic("zero-article", "Zero article", "A2", "Know when plural and uncountable nouns appear without an article."),
    topic(
      "demonstratives",
      "Demonstratives",
      "A1",
      "Use this, that, these and those for distance and discourse reference.",
    ),
    topic(
      "some-any-no",
      "Some, any and no",
      "A1",
      "Express indefinite quantity and absence across statements, questions and negatives.",
    ),
    topic(
      "much-many-lot",
      "Much, many, a lot of",
      "A2",
      "Choose quantity expressions for countable and uncountable nouns.",
    ),
    topic(
      "few-little",
      "Few, a few, little, a little",
      "B1",
      "Distinguish small quantity with positive or limiting meaning.",
    ),
    topic("each-every-all", "Each, every and all", "B1", "Express distribution across members of a group."),
    topic(
      "both-either-neither",
      "Both, either and neither",
      "B1",
      "Refer to two alternatives inclusively, selectively or negatively.",
    ),
    topic("other-another", "Other and another", "B1", "Refer to additional or different people and things."),
  ]),
  section("pronouns", "Pronouns", "grammar.section.pronouns", [
    topic(
      "subject-object-pronouns",
      "Subject and object pronouns",
      "A1",
      "Choose pronoun form according to grammatical role.",
    ),
    topic(
      "possessive-pronouns",
      "Possessive adjectives and pronouns",
      "A1",
      "Express possession with my/mine, your/yours and related forms.",
    ),
    topic(
      "reflexive-pronouns",
      "Reflexive pronouns",
      "A2",
      "Refer back to the subject or add emphasis with myself, yourself and related forms.",
    ),
    topic("reciprocal-pronouns", "Each other and one another", "B1", "Express reciprocal relationships and actions."),
    topic(
      "indefinite-pronouns",
      "Indefinite pronouns",
      "A2",
      "Refer non-specifically with someone, anything, nobody and related forms.",
    ),
    topic(
      "relative-pronouns",
      "Relative pronouns",
      "B1",
      "Link relative clauses using who, which, that, whose and whom.",
    ),
    topic("one-ones", "One and ones", "B1", "Substitute for countable nouns to avoid repetition."),
  ]),
  section("tense-aspect", "Tense & aspect", "grammar.section.tenseAspect", [
    topic("present-simple", "Present simple", "A1", "Describe routines, facts, states and scheduled events."),
    topic(
      "present-continuous",
      "Present continuous",
      "A1",
      "Describe actions in progress, temporary situations and developing change.",
    ),
    topic("past-simple", "Past simple", "A1", "Describe completed past events and states."),
    topic("past-continuous", "Past continuous", "A2", "Frame ongoing background actions around a past time or event."),
    topic(
      "present-perfect",
      "Present perfect",
      "A2",
      "Connect past events or states to the present without a finished past time.",
    ),
    topic(
      "present-perfect-continuous",
      "Present perfect continuous",
      "B1",
      "Focus on duration or ongoing activity leading up to now.",
    ),
    topic("past-perfect", "Past perfect", "B1", "Locate an event earlier than another point in the past."),
    topic(
      "past-perfect-continuous",
      "Past perfect continuous",
      "B2",
      "Show an activity continuing up to a later past point.",
    ),
    topic("future-will", "Future with will", "A2", "Express predictions, spontaneous decisions, offers and promises."),
    topic("be-going-to", "Be going to", "A2", "Express plans, intentions and evidence-based predictions."),
    topic("present-continuous-future", "Present continuous for future", "A2", "Talk about arranged future events."),
    topic(
      "present-simple-future",
      "Present simple for schedules",
      "A2",
      "Use the present simple for timetables and fixed schedules.",
    ),
    topic("future-continuous", "Future continuous", "B1", "Describe an activity in progress at a future time."),
    topic("future-perfect", "Future perfect", "B2", "Describe something completed before a future reference point."),
    topic(
      "future-perfect-continuous",
      "Future perfect continuous",
      "C1",
      "Focus on duration continuing up to a future point.",
    ),
    topic("used-to", "Used to", "A2", "Describe past habits or states that are no longer true."),
    topic("would-past-habit", "Would for past habits", "B1", "Describe repeated past actions in narrative contexts."),
  ]),
  section("auxiliaries-modals", "Auxiliaries & modal verbs", "grammar.section.modals", [
    topic(
      "be-do-have",
      "Be, do and have as auxiliaries",
      "A1",
      "Build tense, aspect, voice, questions and negatives with primary auxiliaries.",
    ),
    topic("can-could", "Can and could", "A1", "Express ability, possibility, permission and requests."),
    topic("may-might", "May and might", "A2", "Express possibility and more formal permission."),
    topic("must-have-to", "Must and have to", "A2", "Express obligation, necessity and strong deduction."),
    topic("should-ought-to", "Should and ought to", "A2", "Give advice, expectations and mild obligation."),
    topic(
      "will-would-modal",
      "Will and would",
      "B1",
      "Express willingness, prediction, habits, requests and hypothetical results.",
    ),
    topic("need-dare", "Need and dare", "B2", "Use lexical and semi-modal patterns for necessity and courage."),
    topic(
      "modal-deduction",
      "Modals of deduction",
      "B1",
      "Express certainty and probability with must, may, might, could and can’t.",
    ),
    topic(
      "modal-perfects",
      "Modal perfects",
      "B2",
      "Evaluate past possibility, deduction, regret and obligation.",
      "modal + have + past participle",
    ),
  ]),
  section("non-finite", "Infinitives, gerunds & participles", "grammar.section.nonFinite", [
    topic(
      "to-infinitive",
      "To-infinitive",
      "A2",
      "Use to + base verb after selected verbs, adjectives, nouns and purpose expressions.",
    ),
    topic(
      "bare-infinitive",
      "Bare infinitive",
      "A2",
      "Use the base verb after modals and selected causative/perception verbs.",
    ),
    topic(
      "gerunds",
      "Gerunds (-ing forms)",
      "A2",
      "Use -ing clauses in noun-like functions and after selected verbs/prepositions.",
    ),
    topic(
      "verb-patterns",
      "Verb + infinitive / gerund patterns",
      "B1",
      "Choose complements according to the governing verb, including meaning changes.",
    ),
    topic("present-participles", "Present participles", "B1", "Use -ing forms in participle clauses and modifiers."),
    topic(
      "past-participles",
      "Past participles",
      "B1",
      "Use past-participle forms in passive, perfect and reduced-clause structures.",
    ),
    topic(
      "perfect-infinitive-gerund",
      "Perfect infinitives and gerunds",
      "C1",
      "Locate non-finite events before the time of the main clause.",
    ),
  ]),
  section("adjectives-adverbs", "Adjectives & adverbs", "grammar.section.adjectivesAdverbs", [
    topic(
      "adjective-position",
      "Adjective position",
      "A2",
      "Distinguish attributive and predicative adjective positions.",
    ),
    topic("adjective-order", "Adjective order", "B1", "Order multiple adjectives naturally before a noun."),
    topic(
      "ed-ing-adjectives",
      "-ed and -ing adjectives",
      "A2",
      "Distinguish feelings from the people or things that cause them.",
    ),
    topic(
      "adverb-types",
      "Types of adverbs",
      "A2",
      "Recognize manner, frequency, time, place, degree and viewpoint adverbs.",
    ),
    topic("adverb-position", "Adverb position", "B1", "Place adverbs according to type, focus and clause structure."),
    topic("comparatives", "Comparatives", "A1", "Compare two entities using -er/more, than and comparative modifiers."),
    topic("superlatives", "Superlatives", "A1", "Identify extremes within a group using -est/most."),
    topic("as-as", "As … as", "A2", "Express equality and inequality in comparison."),
    topic("too-enough", "Too and enough", "A2", "Express excess or sufficiency with adjectives, adverbs and nouns."),
    topic(
      "comparative-structures",
      "Advanced comparative structures",
      "B2",
      "Use the more…the more, increasingly and repeated comparatives.",
    ),
  ]),
  section("prepositions", "Prepositions", "grammar.section.prepositions", [
    topic(
      "prepositions-time",
      "Prepositions of time",
      "A1",
      "Use at, on, in, for, since, during, by and until for temporal relations.",
    ),
    topic(
      "prepositions-place",
      "Prepositions of place",
      "A1",
      "Express location with at, in, on, above, below, between and related forms.",
    ),
    topic(
      "prepositions-movement",
      "Prepositions of movement",
      "A2",
      "Express direction and path with to, into, onto, through, across and along.",
    ),
    topic(
      "dependent-prepositions",
      "Dependent prepositions",
      "B1",
      "Learn adjective, noun and verb combinations that select particular prepositions.",
    ),
    topic(
      "prepositional-phrases",
      "Prepositional phrases",
      "B1",
      "Use preposition-led phrases as modifiers and complements.",
    ),
    topic(
      "preposition-stranding",
      "Preposition stranding",
      "B2",
      "Place a preposition at the end of questions and relative clauses when natural.",
    ),
  ]),
  section("linking", "Conjunctions & linking", "grammar.section.linking", [
    topic(
      "coordinating-conjunctions",
      "Coordinating conjunctions",
      "A1",
      "Join equal words, phrases or clauses with and, but, or, so and yet.",
    ),
    topic(
      "subordinating-conjunctions",
      "Subordinating conjunctions",
      "A2",
      "Introduce reason, time, contrast, condition and purpose clauses.",
    ),
    topic(
      "correlative-conjunctions",
      "Correlative conjunctions",
      "B1",
      "Use paired structures such as both…and, either…or and not only…but also.",
    ),
    topic(
      "linking-adverbials",
      "Linking adverbials",
      "B2",
      "Connect ideas across sentences with however, therefore, moreover and similar markers.",
    ),
    topic(
      "concession-contrast",
      "Concession and contrast",
      "B1",
      "Contrast propositions with although, even though, despite and in spite of.",
    ),
    topic(
      "reason-result-purpose",
      "Reason, result and purpose",
      "B1",
      "Choose because, so, so that, in order to and related structures.",
    ),
  ]),
  section("clauses", "Clause structure", "grammar.section.clauses", [
    topic(
      "independent-dependent",
      "Independent and dependent clauses",
      "A2",
      "Distinguish complete main clauses from subordinate clauses.",
    ),
    topic("noun-clauses", "Noun clauses", "B1", "Use that-, wh- and whether/if-clauses in noun positions."),
    topic(
      "defining-relatives",
      "Defining relative clauses",
      "B1",
      "Identify essential noun information without commas.",
    ),
    topic(
      "nondefining-relatives",
      "Non-defining relative clauses",
      "B1",
      "Add non-essential noun information with commas and non-restrictive relatives.",
    ),
    topic(
      "relative-adverbs",
      "Where, when and why in relative clauses",
      "B1",
      "Link places, times and reasons to relative information.",
    ),
    topic(
      "adverbial-clauses",
      "Adverbial clauses",
      "B1",
      "Modify a main clause with time, reason, condition, contrast, purpose or result.",
    ),
    topic(
      "participle-clauses",
      "Participle clauses",
      "B2",
      "Compress related clauses using -ing, past participle or having + participle.",
    ),
    topic(
      "reduced-relatives",
      "Reduced relative clauses",
      "B2",
      "Shorten relative clauses when the structure permits it.",
    ),
  ]),
  section("conditionals", "Conditionals & hypotheticals", "grammar.section.conditionals", [
    topic("zero-conditional", "Zero conditional", "A2", "Express general truths and predictable results."),
    topic("first-conditional", "First conditional", "A2", "Express realistic future conditions and consequences."),
    topic("second-conditional", "Second conditional", "B1", "Express unreal or unlikely present/future situations."),
    topic("third-conditional", "Third conditional", "B1", "Imagine unreal past conditions and their consequences."),
    topic(
      "mixed-conditionals",
      "Mixed conditionals",
      "B2",
      "Combine past conditions with present results or present conditions with past results.",
    ),
    topic(
      "conditional-alternatives",
      "Unless, provided and as long as",
      "B2",
      "Express conditions without a basic if-clause.",
    ),
    topic("wish-if-only", "Wish and if only", "B1", "Express regret, dissatisfaction and unreal desires."),
    topic(
      "would-rather-time",
      "Would rather and it’s time",
      "B2",
      "Express preference and desired change with past-form hypotheticals.",
    ),
    topic(
      "inverted-conditionals",
      "Inverted conditionals",
      "C1",
      "Form formal conditionals with had, were or should without if.",
    ),
  ]),
  section("passive-causative", "Passive & causative structures", "grammar.section.passive", [
    topic(
      "passive-basics",
      "Passive voice",
      "A2",
      "Shift focus from the doer to the receiver using be + past participle.",
    ),
    topic(
      "passive-tenses",
      "Passive across tenses",
      "B1",
      "Combine passive voice with simple, continuous, perfect and modal structures.",
    ),
    topic(
      "passive-two-objects",
      "Passive with two objects",
      "B2",
      "Choose which object becomes subject with verbs such as give and tell.",
    ),
    topic(
      "reporting-passive",
      "Reporting passives",
      "C1",
      "Use it is said that and subject + is said to structures for impersonal reporting.",
    ),
    topic(
      "have-get-done",
      "Have / get something done",
      "B1",
      "Express arranging for another person to perform a service.",
    ),
    topic(
      "causative-verbs",
      "Make, let, have and get",
      "B1",
      "Express causing, allowing or arranging actions with different complement patterns.",
    ),
  ]),
  section("reported-speech", "Reported speech", "grammar.section.reportedSpeech", [
    topic(
      "reported-statements",
      "Reported statements",
      "B1",
      "Report what someone said with appropriate pronoun, time and tense choices.",
    ),
    topic("reported-questions", "Reported questions", "B1", "Embed questions without question word order."),
    topic(
      "reported-commands",
      "Reported commands and requests",
      "B1",
      "Report imperatives using tell/ask + object + infinitive.",
    ),
    topic("backshift", "Tense backshift", "B1", "Shift tense when the reporting context requires a past viewpoint."),
    topic(
      "reporting-verbs",
      "Reporting verb patterns",
      "B2",
      "Use verbs such as admit, deny, suggest, warn and advise with their complement patterns.",
    ),
    topic(
      "reporting-distance",
      "Reporting without backshift",
      "B2",
      "Keep original tense when information remains current or the speaker chooses immediacy.",
    ),
  ]),
  section("agreement-reference", "Agreement, reference & information structure", "grammar.section.agreement", [
    topic(
      "subject-verb-agreement",
      "Subject–verb agreement",
      "A2",
      "Match finite verb number with simple and complex subjects.",
    ),
    topic("there-is-are", "There is / there are", "A1", "Introduce the existence or presence of people and things."),
    topic("dummy-it", "Dummy it", "B1", "Use it for weather, time, distance and extraposed clauses."),
    topic("pronoun-reference", "Pronoun reference", "B1", "Keep pronoun antecedents clear and consistent."),
    topic("parallelism", "Parallel structure", "B2", "Keep coordinated grammatical elements in matching forms."),
    topic(
      "end-focus",
      "End focus and end weight",
      "C1",
      "Organize clauses so newer or heavier information tends to appear later.",
    ),
  ]),
  section("advanced", "Advanced grammar", "grammar.section.advanced", [
    topic(
      "negative-inversion",
      "Negative inversion",
      "C1",
      "Invert auxiliary and subject after fronted negative or restrictive expressions.",
    ),
    topic(
      "other-inversion",
      "Other inversion patterns",
      "C1",
      "Use inversion after so/such, place expressions and selected formal structures.",
    ),
    topic("cleft-sentences", "Cleft sentences", "C1", "Highlight information with it-clefts and wh-clefts."),
    topic("emphatic-do", "Emphatic do", "B2", "Use do/does/did in affirmative clauses for contrastive emphasis."),
    topic(
      "fronting",
      "Fronting",
      "C1",
      "Move constituents to clause-initial position for topic, contrast or literary effect.",
    ),
    topic("ellipsis", "Ellipsis", "B2", "Omit recoverable material without losing grammatical interpretation."),
    topic("substitution", "Substitution", "B2", "Avoid repetition with do so, so/not, one/ones and related forms."),
    topic(
      "subjunctive",
      "Subjunctive and mandative forms",
      "C1",
      "Use formal base-form clauses after demands, recommendations and necessity expressions.",
    ),
    topic(
      "nominalisation",
      "Nominalisation",
      "C1",
      "Turn processes and qualities into noun phrases for denser formal style.",
    ),
    topic(
      "hedging-stance",
      "Hedging and stance grammar",
      "C1",
      "Adjust certainty and interpersonal force with modal, adverbial and reporting structures.",
    ),
    topic(
      "complex-embedding",
      "Complex clause embedding",
      "C2",
      "Manage multiple layers of subordination and modification while keeping reference clear.",
    ),
    topic(
      "marked-information-structure",
      "Marked information structure",
      "C2",
      "Use advanced ordering, dislocation and emphasis strategically for discourse effect.",
    ),
  ]),
]);

export const GRAMMAR_TOPICS: readonly GrammarTopic[] = Object.freeze(
  GRAMMAR_SECTIONS.flatMap((grammarSection) =>
    grammarSection.topics.map((item) =>
      Object.freeze({ ...item, sectionId: grammarSection.id, sectionTitle: grammarSection.title }),
    ),
  ),
);

const sectionTopicIds = (sectionId: string): string[] =>
  (GRAMMAR_SECTIONS.find((item) => item.id === sectionId)?.topics ?? []).map((item) => item.id);

const grammarSubgroup = (id: string, titleKey: string, topicIds: readonly string[]): GrammarSubgroup =>
  Object.freeze({ id, titleKey, topicIds: Object.freeze(topicIds) });
const grammarGroup = (
  id: string,
  titleKey: string,
  descriptionKey: string,
  subgroups: readonly GrammarSubgroup[],
): GrammarGroup => Object.freeze({ id, titleKey, descriptionKey, subgroups: Object.freeze(subgroups) });

export const GRAMMAR_GROUPS: readonly GrammarGroup[] = Object.freeze([
  grammarGroup("sentence-basics", "grammar.group.sentenceBasics.title", "grammar.group.sentenceBasics.copy", [
    grammarSubgroup("core-sentences", "grammar.subgroup.coreSentences", sectionTopicIds("foundations")),
  ]),
  grammarGroup("tenses-time", "grammar.group.tenses.title", "grammar.group.tenses.copy", [
    grammarSubgroup("present", "grammar.subgroup.present", [
      "present-simple",
      "present-continuous",
      "present-perfect",
      "present-perfect-continuous",
    ]),
    grammarSubgroup("past", "grammar.subgroup.past", [
      "past-simple",
      "past-continuous",
      "past-perfect",
      "past-perfect-continuous",
      "used-to",
      "would-past-habit",
    ]),
    grammarSubgroup("future", "grammar.subgroup.future", [
      "future-will",
      "be-going-to",
      "present-continuous-future",
      "present-simple-future",
      "future-continuous",
      "future-perfect",
      "future-perfect-continuous",
    ]),
  ]),
  grammarGroup("nouns-reference", "grammar.group.nounsReference.title", "grammar.group.nounsReference.copy", [
    grammarSubgroup("nouns", "grammar.subgroup.nouns", sectionTopicIds("nouns")),
    grammarSubgroup("articles-determiners", "grammar.subgroup.articlesDeterminers", sectionTopicIds("determiners")),
    grammarSubgroup("pronouns", "grammar.subgroup.pronouns", sectionTopicIds("pronouns")),
  ]),
  grammarGroup("modals-auxiliaries", "grammar.group.modals.title", "grammar.group.modals.copy", [
    grammarSubgroup("modals-auxiliaries", "grammar.subgroup.modalsAuxiliaries", sectionTopicIds("auxiliaries-modals")),
  ]),
  grammarGroup("verb-patterns", "grammar.group.verbPatterns.title", "grammar.group.verbPatterns.copy", [
    grammarSubgroup("infinitives-gerunds", "grammar.subgroup.infinitivesGerunds", [
      "to-infinitive",
      "bare-infinitive",
      "gerunds",
      "verb-patterns",
      "perfect-infinitive-gerund",
    ]),
    grammarSubgroup("participles", "grammar.subgroup.participles", ["present-participles", "past-participles"]),
  ]),
  grammarGroup("adjectives-adverbs", "grammar.group.adjectivesAdverbs.title", "grammar.group.adjectivesAdverbs.copy", [
    grammarSubgroup("adjectives", "grammar.subgroup.adjectives", [
      "adjective-position",
      "adjective-order",
      "ed-ing-adjectives",
    ]),
    grammarSubgroup("adverbs", "grammar.subgroup.adverbs", ["adverb-types", "adverb-position"]),
    grammarSubgroup("comparison", "grammar.subgroup.comparison", [
      "comparatives",
      "superlatives",
      "as-as",
      "too-enough",
      "comparative-structures",
    ]),
  ]),
  grammarGroup(
    "prepositions-linking",
    "grammar.group.prepositionsLinking.title",
    "grammar.group.prepositionsLinking.copy",
    [
      grammarSubgroup("prepositions", "grammar.subgroup.prepositions", sectionTopicIds("prepositions")),
      grammarSubgroup("linking", "grammar.subgroup.linking", sectionTopicIds("linking")),
    ],
  ),
  grammarGroup("clauses", "grammar.group.clauses.title", "grammar.group.clauses.copy", [
    grammarSubgroup("relative-clauses", "grammar.subgroup.relativeClauses", [
      "defining-relatives",
      "nondefining-relatives",
      "relative-adverbs",
      "reduced-relatives",
    ]),
    grammarSubgroup("noun-adverbial-clauses", "grammar.subgroup.nounAdverbialClauses", [
      "independent-dependent",
      "noun-clauses",
      "adverbial-clauses",
    ]),
    grammarSubgroup("participle-clauses", "grammar.subgroup.participleClauses", ["participle-clauses"]),
  ]),
  grammarGroup(
    "conditionals-wishes",
    "grammar.group.conditionalsWishes.title",
    "grammar.group.conditionalsWishes.copy",
    [
      grammarSubgroup("conditionals", "grammar.subgroup.conditionals", [
        "zero-conditional",
        "first-conditional",
        "second-conditional",
        "third-conditional",
        "mixed-conditionals",
        "conditional-alternatives",
        "inverted-conditionals",
      ]),
      grammarSubgroup("wish-if-only", "grammar.subgroup.wishIfOnly", ["wish-if-only"]),
      grammarSubgroup("would-rather-time", "grammar.subgroup.wouldRatherTime", ["would-rather-time"]),
    ],
  ),
  grammarGroup("passive-causative", "grammar.group.passiveCausative.title", "grammar.group.passiveCausative.copy", [
    grammarSubgroup("passive", "grammar.subgroup.passive", [
      "passive-basics",
      "passive-tenses",
      "passive-two-objects",
      "reporting-passive",
    ]),
    grammarSubgroup("causative", "grammar.subgroup.causative", ["have-get-done", "causative-verbs"]),
  ]),
  grammarGroup("reported-speech", "grammar.group.reportedSpeech.title", "grammar.group.reportedSpeech.copy", [
    grammarSubgroup("reported-speech", "grammar.subgroup.reportedSpeech", sectionTopicIds("reported-speech")),
  ]),
  grammarGroup("agreement-information", "grammar.group.agreement.title", "grammar.group.agreement.copy", [
    grammarSubgroup("agreement-reference", "grammar.subgroup.agreementReference", [
      "subject-verb-agreement",
      "there-is-are",
      "dummy-it",
      "pronoun-reference",
    ]),
    grammarSubgroup("information-structure", "grammar.subgroup.informationStructure", ["parallelism", "end-focus"]),
  ]),
  grammarGroup("advanced-structures", "grammar.group.advanced.title", "grammar.group.advanced.copy", [
    grammarSubgroup("emphasis-inversion", "grammar.subgroup.emphasisInversion", [
      "negative-inversion",
      "other-inversion",
      "cleft-sentences",
      "emphatic-do",
      "fronting",
    ]),
    grammarSubgroup("ellipsis-substitution", "grammar.subgroup.ellipsisSubstitution", ["ellipsis", "substitution"]),
    grammarSubgroup("formal-discourse", "grammar.subgroup.formalDiscourse", [
      "subjunctive",
      "nominalisation",
      "hedging-stance",
      "complex-embedding",
      "marked-information-structure",
    ]),
  ]),
]);

const TOPIC_BY_ID: ReadonlyMap<string, GrammarTopic> = new Map(GRAMMAR_TOPICS.map((item) => [item.id, item]));

const GRAMMAR_TOPIC_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  "passive-present": "passive-basics",
  "passive-past": "passive-tenses",
  "defining-relative": "defining-relatives",
  "contrast-concession": "concession-contrast",
  "wish-past": "wish-if-only",
});

export function canonicalGrammarTopicId(value: unknown): string {
  const id = String(value || "").trim();
  const canonical = GRAMMAR_TOPIC_ALIASES[id] || id;
  return TOPIC_BY_ID.has(canonical) ? canonical : "";
}

export function grammarTopic(value: unknown): GrammarTopic | null {
  const id = canonicalGrammarTopicId(value);
  return id ? TOPIC_BY_ID.get(id) || null : null;
}

export function grammarGroupTopics(groupId: string, subgroupId = ""): GrammarTopic[] {
  const group = GRAMMAR_GROUPS.find((item) => item.id === groupId);
  if (!group) return [];
  const subgroups = subgroupId ? group.subgroups.filter((item) => item.id === subgroupId) : group.subgroups;
  return subgroups.flatMap((item) =>
    item.topicIds.map((id) => TOPIC_BY_ID.get(id)).filter((entry): entry is GrammarTopic => Boolean(entry)),
  );
}

export function grammarCatalogStats(): GrammarCatalogStats {
  const byLevel = Object.fromEntries(GRAMMAR_LEVELS.map((level) => [level, 0]));
  for (const item of GRAMMAR_TOPICS) byLevel[item.level] = (byLevel[item.level] || 0) + 1;
  return Object.freeze({
    topics: GRAMMAR_TOPICS.length,
    sections: GRAMMAR_SECTIONS.length,
    levels: GRAMMAR_LEVELS.length,
    byLevel: Object.freeze(byLevel),
  });
}

export function filterGrammarTopics({
  query = "",
  level = "all",
  sectionId = "all",
}: GrammarTopicFilter = {}): GrammarTopic[] {
  const normalizedQuery = normalizeSearch(query);
  return GRAMMAR_TOPICS.filter((item) => {
    if (level !== "all" && item.level !== level) return false;
    if (sectionId !== "all" && item.sectionId !== sectionId) return false;
    if (!normalizedQuery) return true;
    return normalizeSearch(
      [item.title, item.summary, item.pattern, item.sectionTitle, grammarLessonSearchText(item.id)].join(" "),
    ).includes(normalizedQuery);
  });
}

export function groupedGrammarTopics(items: readonly { readonly id: string }[] = GRAMMAR_TOPICS): GrammarSection[] {
  const ids = new Set((Array.isArray(items) ? items : []).map((item) => item.id));
  return GRAMMAR_SECTIONS.map((grammarSection) => ({
    ...grammarSection,
    topics: grammarSection.topics.filter((item) => ids.has(item.id)),
  })).filter((grammarSection) => grammarSection.topics.length > 0);
}

function normalizeSearch(value: unknown): string {
  return String(value || "")
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase();
}
