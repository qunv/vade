import { compare, form, lesson, mistake, quickCheck, text, use } from "./lesson-builders";
import type { GrammarLessonMap } from "./types";

const EN = text;

const SENTENCE_LESSONS: GrammarLessonMap = {
  "basic-word-order": lesson(
    EN(
      "English depends strongly on word order: put the subject before the verb, then the object or complement.",
      "Tiếng Anh phụ thuộc mạnh vào trật tự từ: đặt chủ ngữ trước động từ, sau đó là tân ngữ hoặc bổ ngữ.",
    ),
    {
      aliases: ["svo", "subject verb object", "word order"],
      forms: [
        form(EN("Action sentence", "Câu hành động"), "S + V + O", "The team released the update."),
        form(EN("Linking sentence", "Câu với động từ nối"), "S + linking V + C", "The update looks stable."),
        form(
          EN("Place/time", "Nơi chốn/thời gian"),
          "S + V + O/C + place + time",
          "We met the client in Hanoi yesterday.",
        ),
      ],
      uses: [
        use(
          EN("Build the neutral sentence first", "Dựng câu trung tính trước"),
          EN(
            "Start with the core S–V relationship, then add objects, complements and optional details.",
            "Bắt đầu bằng quan hệ S–V cốt lõi, rồi thêm tân ngữ, bổ ngữ và chi tiết tùy chọn.",
          ),
          "My sister bought a new laptop last week.",
        ),
      ],
      comparisons: [
        compare(
          EN("English vs flexible word order", "Tiếng Anh và ngôn ngữ có trật tự linh hoạt"),
          {
            label: "Neutral English",
            example: "I really like this book.",
            meaning: EN("Subject stays before the verb.", "Chủ ngữ đứng trước động từ."),
          },
          {
            label: "Marked / unusual",
            example: "This book, I really like.",
            meaning: EN(
              "Possible only for special emphasis or discourse effect.",
              "Chỉ tự nhiên trong ngữ cảnh nhấn mạnh hoặc diễn ngôn đặc biệt.",
            ),
          },
          EN(
            "Use S + V + O/C as your safe default; move elements only when a specific grammar pattern allows it.",
            "Dùng S + V + O/C làm mặc định an toàn; chỉ đảo vị trí khi có cấu trúc ngữ pháp cụ thể cho phép.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "Always I check the logs.",
          "I always check the logs.",
          EN(
            "Frequency adverbs normally go before the main verb, not before the subject.",
            "Trạng từ tần suất thường đứng trước động từ chính, không đứng trước chủ ngữ.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Put in neutral order: yesterday / the team / fixed / the bug",
          "Sắp xếp theo trật tự trung tính: yesterday / the team / fixed / the bug",
        ),
        "The team fixed the bug yesterday.",
        EN(
          "Subject + verb + object comes first; time commonly comes later.",
          "Chủ ngữ + động từ + tân ngữ đứng trước; thời gian thường đứng sau.",
        ),
      ),
    },
  ),

  "subject-predicate": lesson(
    EN(
      "Every complete clause says something about a subject; the predicate contains the verb and what is asserted about that subject.",
      "Mỗi mệnh đề hoàn chỉnh nói điều gì đó về một chủ ngữ; vị ngữ chứa động từ và thông tin được nêu về chủ ngữ đó.",
    ),
    {
      aliases: ["subject predicate", "find subject", "clause parts"],
      forms: [
        form(EN("Core clause", "Mệnh đề cốt lõi"), "Subject + Predicate", "The new policy | affects small businesses."),
        form(EN("Compound subject", "Chủ ngữ ghép"), "S + and + S + predicate", "Tom and Maya work remotely."),
      ],
      uses: [
        use(
          EN("Find the finite verb first", "Tìm động từ chia thì trước"),
          EN(
            "The subject normally controls agreement with the finite verb; everything built around that verb forms the predicate.",
            "Chủ ngữ thường quyết định hòa hợp với động từ chia thì; phần xoay quanh động từ đó tạo thành vị ngữ.",
          ),
          "The list of changes is on the website.",
        ),
      ],
      comparisons: [
        compare(
          EN("Grammatical subject vs doer", "Chủ ngữ ngữ pháp và người thực hiện"),
          {
            label: "Active",
            example: "The company changed the rule.",
            meaning: EN("The subject is also the doer.", "Chủ ngữ cũng là người thực hiện."),
          },
          {
            label: "Passive",
            example: "The rule was changed.",
            meaning: EN("The subject receives the action.", "Chủ ngữ nhận tác động."),
          },
          EN(
            "Subject is a grammatical role, not always the person or thing doing the action.",
            "Chủ ngữ là vai trò ngữ pháp, không phải lúc nào cũng là người/vật thực hiện hành động.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "The list of changes are long.",
          "The list of changes is long.",
          EN("The head of the subject is list, not changes.", "Hạt nhân của chủ ngữ là list, không phải changes."),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "What is the subject in: ‘The results of the survey were surprising’ ?",
          "Chủ ngữ trong câu ‘The results of the survey were surprising’ là gì?",
        ),
        "The results of the survey",
        EN(
          "The whole noun phrase is the subject; results is its head noun.",
          "Toàn bộ cụm danh từ là chủ ngữ; results là danh từ trung tâm.",
        ),
      ),
    },
  ),

  statements: lesson(
    EN(
      "A statement presents information; choose the clause pattern according to what the verb needs after it.",
      "Câu trần thuật đưa ra thông tin; chọn mẫu câu dựa trên thành phần mà động từ cần phía sau.",
    ),
    {
      aliases: ["declarative sentence", "statement patterns", "svo svoo svoc"],
      forms: [
        form(EN("Intransitive", "Nội động"), "S + V", "Prices fell."),
        form(EN("Transitive", "Ngoại động"), "S + V + O", "They launched the product."),
        form(EN("Complement", "Bổ ngữ"), "S + V + C", "The plan seems realistic."),
        form(EN("Two objects", "Hai tân ngữ"), "S + V + IO + DO", "She sent me the file."),
      ],
      uses: [
        use(
          EN("Follow the verb's valency", "Theo cấu trúc mà động từ yêu cầu"),
          EN(
            "Some verbs need no object, some need one, and linking verbs take a complement rather than an object.",
            "Một số động từ không cần tân ngữ, một số cần tân ngữ, còn động từ nối đi với bổ ngữ thay vì tân ngữ.",
          ),
          "The server became unstable.",
        ),
      ],
      comparisons: [
        compare(
          EN("Object vs complement", "Tân ngữ và bổ ngữ"),
          {
            label: "Object",
            example: "She opened the door.",
            meaning: EN("Receives the action.", "Nhận tác động của hành động."),
          },
          {
            label: "Complement",
            example: "She became a manager.",
            meaning: EN("Describes or identifies the subject.", "Mô tả hoặc xác định chủ ngữ."),
          },
          EN(
            "A linking verb such as be, seem or become normally takes a complement, not a direct object.",
            "Động từ nối như be, seem, become thường đi với bổ ngữ, không phải tân ngữ trực tiếp.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "She explained me the problem.",
          "She explained the problem to me.",
          EN(
            "Explain does not normally use the double-object pattern.",
            "Explain thường không dùng cấu trúc hai tân ngữ trực tiếp.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN("Which pattern is ‘The news made everyone nervous’ ?", "‘The news made everyone nervous’ thuộc mẫu nào?"),
        "S + V + O + C",
        EN("Everyone is the object; nervous describes that object.", "Everyone là tân ngữ; nervous mô tả tân ngữ đó."),
      ),
    },
  ),

  negation: lesson(
    EN(
      "Negation attaches to an auxiliary; if a simple present or past clause has no auxiliary, English adds do-support.",
      "Phủ định gắn vào trợ động từ; nếu câu hiện tại đơn hoặc quá khứ đơn chưa có trợ động từ, tiếng Anh thêm do-support.",
    ),
    {
      aliases: ["not", "do not", "doesn't", "didn't", "negative sentence"],
      forms: [
        form(EN("Be", "Động từ be"), "S + be + not + ...", "She isn't ready."),
        form(
          EN("Existing auxiliary/modal", "Đã có trợ động từ/modal"),
          "S + auxiliary/modal + not + V",
          "They haven't finished.",
        ),
        form(EN("Do-support", "Do-support"), "S + do/does/did + not + V1", "He doesn't agree."),
      ],
      uses: [
        use(
          EN("Negate the finite verb", "Phủ định động từ chia thì"),
          EN(
            "Put not after the finite auxiliary; use do only when no other auxiliary is available in a simple tense.",
            "Đặt not sau trợ động từ chia thì; chỉ dùng do khi câu simple không có trợ động từ khác.",
          ),
          "I didn't see the message.",
        ),
      ],
      comparisons: [
        compare(
          EN("Not vs no", "Not và no"),
          {
            label: "not",
            example: "The result is not clear.",
            meaning: EN(
              "Negates a verb phrase, adjective or larger expression.",
              "Phủ định cụm động từ, tính từ hoặc biểu thức lớn hơn.",
            ),
          },
          {
            label: "no",
            example: "There is no evidence.",
            meaning: EN("Determiner before a noun.", "Từ hạn định đứng trước danh từ."),
          },
          EN(
            "Use no directly with a noun; use not with the clause's verb or complement.",
            "Dùng no trực tiếp trước danh từ; dùng not với động từ hoặc bổ ngữ của mệnh đề.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "She doesn't likes it.",
          "She doesn't like it.",
          EN("After does/did, the main verb returns to V1.", "Sau does/did, động từ chính trở về V1."),
        ),
      ],
      quickCheck: quickCheck(
        EN("Make negative: ‘He understood the question.’", "Chuyển sang phủ định: ‘He understood the question.’"),
        "He didn't understand the question.",
        EN("Past simple uses did not + V1.", "Quá khứ đơn dùng did not + V1."),
      ),
    },
  ),

  "yes-no-questions": lesson(
    EN(
      "Yes/no questions put the finite auxiliary before the subject; simple tenses use do-support when no auxiliary is present.",
      "Câu hỏi yes/no đưa trợ động từ chia thì lên trước chủ ngữ; thì simple dùng do-support nếu chưa có trợ động từ.",
    ),
    {
      aliases: ["yes no question", "do you", "are you", "have you"],
      forms: [
        form(EN("Be", "Be"), "Be + S + ...?", "Are you ready?"),
        form(EN("Auxiliary/modal", "Trợ động từ/modal"), "Aux/modal + S + V...?", "Have they finished?"),
        form(EN("Do-support", "Do-support"), "Do/Does/Did + S + V1?", "Did she call?"),
      ],
      uses: [
        use(
          EN("Ask for confirmation", "Hỏi để xác nhận"),
          EN(
            "Use this structure when the expected answer is broadly yes/no rather than a missing information word.",
            "Dùng cấu trúc này khi câu trả lời chủ yếu là yes/no thay vì một thông tin còn thiếu.",
          ),
          "Can we start now?",
        ),
      ],
      comparisons: [
        compare(
          EN("Yes/no vs statement word order", "Câu hỏi yes/no và trật tự câu trần thuật"),
          {
            label: "Statement",
            example: "You are ready.",
            meaning: EN("Subject before auxiliary.", "Chủ ngữ đứng trước trợ động từ."),
          },
          {
            label: "Question",
            example: "Are you ready?",
            meaning: EN("Finite auxiliary before subject.", "Trợ động từ chia thì đứng trước chủ ngữ."),
          },
          EN(
            "Question formation changes the position of the finite auxiliary, not the whole verb phrase.",
            "Câu hỏi chỉ đảo vị trí trợ động từ chia thì, không đảo toàn bộ cụm động từ.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "Did she called you?",
          "Did she call you?",
          EN(
            "Did carries the past tense, so the main verb stays in V1.",
            "Did mang dấu hiệu quá khứ nên động từ chính giữ V1.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN("Turn into a question: ‘They have arrived.’", "Đổi thành câu hỏi: ‘They have arrived.’"),
        "Have they arrived?",
        EN("Move the finite auxiliary have before the subject.", "Đưa trợ động từ chia thì have lên trước chủ ngữ."),
      ),
    },
  ),

  "wh-questions": lesson(
    EN(
      "A wh-question combines a missing-information word with normal question order—except when the wh-word itself is the subject.",
      "Câu hỏi wh kết hợp từ hỏi với trật tự câu hỏi thông thường—trừ khi chính từ wh là chủ ngữ.",
    ),
    {
      aliases: ["wh question", "what where when why how", "subject question"],
      forms: [
        form(EN("Object/detail question", "Hỏi tân ngữ/chi tiết"), "Wh + auxiliary + S + V...?", "Where do you work?"),
        form(EN("With be", "Với be"), "Wh + be + S...?", "Why is she upset?"),
        form(EN("Subject question", "Câu hỏi chủ ngữ"), "Who/What + V...?", "Who called you?"),
      ],
      uses: [
        use(
          EN("Identify the missing role", "Xác định vai trò còn thiếu"),
          EN(
            "If the missing information is the subject, do not add do-support; otherwise use ordinary question order.",
            "Nếu thông tin thiếu là chủ ngữ, không thêm do-support; nếu không, dùng trật tự câu hỏi thông thường.",
          ),
          "Who sent this? / Who did you send this to?",
        ),
      ],
      comparisons: [
        compare(
          EN("Subject vs object question", "Câu hỏi chủ ngữ và tân ngữ"),
          {
            label: "Subject",
            example: "Who broke the window?",
            meaning: EN("Who = the doer; no do-support.", "Who = người thực hiện; không dùng do-support."),
          },
          {
            label: "Object",
            example: "Who did you call?",
            meaning: EN("Who = object; use question order.", "Who = tân ngữ; dùng trật tự câu hỏi."),
          },
          EN(
            "Ask whether the wh-word replaces the subject before deciding to use do/does/did.",
            "Hãy xác định từ wh có thay thế chủ ngữ hay không trước khi quyết định dùng do/does/did.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "Who did call you?",
          "Who called you?",
          EN(
            "In a neutral subject question, who already occupies the subject position.",
            "Trong câu hỏi chủ ngữ trung tính, who đã đứng ở vị trí chủ ngữ.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN("Ask about the object in ‘Maya bought a camera.’", "Hỏi về tân ngữ trong ‘Maya bought a camera.’"),
        "What did Maya buy?",
        EN(
          "The missing element is the object, so use did + subject + V1.",
          "Thành phần thiếu là tân ngữ nên dùng did + chủ ngữ + V1.",
        ),
      ),
    },
  ),

  "question-tags": lesson(
    EN(
      "A question tag usually reverses the polarity of the statement and repeats its auxiliary with a pronoun subject.",
      "Question tag thường đảo tính khẳng định/phủ định của mệnh đề chính và lặp lại trợ động từ với chủ ngữ đại từ.",
    ),
    {
      aliases: ["question tag", "isn't it", "don't you", "tag questions"],
      forms: [
        form(
          EN("Positive statement", "Mệnh đề khẳng định"),
          "positive clause, negative tag?",
          "You're ready, aren't you?",
        ),
        form(
          EN("Negative statement", "Mệnh đề phủ định"),
          "negative clause, positive tag?",
          "She hasn't called, has she?",
        ),
        form(EN("Do-support", "Do-support"), "simple clause, do/does/did tag?", "He works here, doesn't he?"),
      ],
      uses: [
        use(
          EN("Check or invite agreement", "Xác nhận hoặc mời đồng tình"),
          EN(
            "Tags can genuinely ask for confirmation or simply invite the listener to agree; intonation changes the force.",
            "Tag có thể thực sự hỏi để xác nhận hoặc chỉ mời người nghe đồng tình; ngữ điệu làm thay đổi sắc thái.",
          ),
          "Nice weather, isn't it?",
        ),
      ],
      comparisons: [
        compare(
          EN("Falling vs rising intonation", "Ngữ điệu xuống và lên"),
          {
            label: "Falling",
            example: "It's good, isn't it? ↘",
            meaning: EN("Speaker expects agreement.", "Người nói kỳ vọng đồng tình."),
          },
          {
            label: "Rising",
            example: "You sent it, didn't you? ↗",
            meaning: EN("More genuine check.", "Mang tính xác nhận thực sự hơn."),
          },
          EN(
            "Grammar chooses the auxiliary/polarity; intonation helps signal the speaker's certainty.",
            "Ngữ pháp quyết định trợ động từ/tính khẳng định; ngữ điệu thể hiện mức độ chắc chắn của người nói.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "She can swim, doesn't she?",
          "She can swim, can't she?",
          EN(
            "Repeat the clause's auxiliary/modal in the tag.",
            "Lặp lại trợ động từ/modal của mệnh đề trong phần tag.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN("Complete: ‘They didn't leave, ___?’", "Hoàn thành: ‘They didn't leave, ___?’"),
        "did they?",
        EN(
          "A negative statement takes a positive tag with the same auxiliary.",
          "Mệnh đề phủ định đi với tag khẳng định dùng cùng trợ động từ.",
        ),
      ),
    },
  ),

  imperatives: lesson(
    EN(
      "Imperatives use the base verb and normally omit the subject you; they can instruct, request, warn or invite.",
      "Câu mệnh lệnh dùng động từ nguyên mẫu và thường lược chủ ngữ you; có thể dùng để hướng dẫn, yêu cầu, cảnh báo hoặc mời.",
    ),
    {
      aliases: ["imperative", "commands", "don't", "let's"],
      forms: [
        form(EN("Positive", "Khẳng định"), "V1 + ...", "Open the file."),
        form(EN("Negative", "Phủ định"), "Don't + V1 + ...", "Don't close the window."),
        form(EN("Suggestion with let's", "Đề nghị với let's"), "Let's + V1", "Let's try again."),
      ],
      uses: [
        use(
          EN("Control tone with softeners", "Điều chỉnh sắc thái bằng từ làm mềm"),
          EN(
            "Please, could you and contextual wording can make an instruction sound less abrupt.",
            "Please, could you và cách diễn đạt theo ngữ cảnh có thể làm yêu cầu bớt trực tiếp.",
          ),
          "Please take a seat.",
        ),
      ],
      comparisons: [
        compare(
          EN("Imperative vs request", "Mệnh lệnh và lời yêu cầu"),
          {
            label: "Imperative",
            example: "Send me the file, please.",
            meaning: EN("Direct instruction/request.", "Yêu cầu/hướng dẫn trực tiếp."),
          },
          {
            label: "Question request",
            example: "Could you send me the file?",
            meaning: EN("More indirect and often more polite.", "Gián tiếp và thường lịch sự hơn."),
          },
          EN(
            "Choose form according to relationship and context, not only grammar correctness.",
            "Chọn dạng theo quan hệ và ngữ cảnh, không chỉ theo tính đúng ngữ pháp.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "Don't to touch that.",
          "Don't touch that.",
          EN("Don't is followed by the base verb without to.", "Don't đi với động từ nguyên mẫu không có to."),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Make a negative instruction from ‘Press this button.’",
          "Tạo câu hướng dẫn phủ định từ ‘Press this button.’",
        ),
        "Don't press this button.",
        EN("Negative imperatives use don't + V1.", "Mệnh lệnh phủ định dùng don't + V1."),
      ),
    },
  ),

  exclamatives: lesson(
    EN(
      "Exclamatives package strong reaction around either a noun phrase with what or an adjective/adverb with how.",
      "Câu cảm thán diễn tả phản ứng mạnh bằng cụm danh từ với what hoặc tính từ/trạng từ với how.",
    ),
    {
      aliases: ["what a", "how adjective", "exclamation grammar"],
      forms: [
        form(
          EN("Countable noun", "Danh từ đếm được"),
          "What + a/an + adjective + singular noun!",
          "What a beautiful day!",
        ),
        form(
          EN("Plural/uncountable noun", "Danh từ số nhiều/không đếm được"),
          "What + adjective + noun!",
          "What terrible weather!",
        ),
        form(EN("Adjective/adverb", "Tính từ/trạng từ"), "How + adjective/adverb + S + V!", "How quickly time passes!"),
      ],
      uses: [
        use(
          EN("React, don't merely describe", "Bộc lộ phản ứng, không chỉ mô tả"),
          EN(
            "Exclamative grammar foregrounds the speaker's emotional evaluation.",
            "Cấu trúc cảm thán đưa đánh giá cảm xúc của người nói lên nổi bật.",
          ),
          "What an incredible result!",
        ),
      ],
      comparisons: [
        compare(
          EN("What vs how", "What và how"),
          {
            label: "What",
            example: "What a useful tool!",
            meaning: EN("Centers a noun phrase.", "Lấy cụm danh từ làm trung tâm."),
          },
          {
            label: "How",
            example: "How useful this tool is!",
            meaning: EN("Centers an adjective/adverb.", "Lấy tính từ/trạng từ làm trung tâm."),
          },
          EN(
            "Look at what follows the exclamative word: noun phrase → what; adjective/adverb → how.",
            "Nhìn thành phần theo sau từ cảm thán: cụm danh từ → what; tính từ/trạng từ → how.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "How a beautiful day!",
          "What a beautiful day!",
          EN("A singular countable noun phrase uses what a/an.", "Cụm danh từ đếm được số ít dùng what a/an."),
        ),
      ],
      quickCheck: quickCheck(
        EN("Complete: ‘___ amazing idea!’", "Hoàn thành: ‘___ amazing idea!’"),
        "What an",
        EN(
          "Idea is a singular countable noun, so use what + an.",
          "Idea là danh từ đếm được số ít nên dùng what + an.",
        ),
      ),
    },
  ),
};

const NOUN_REFERENCE_LESSONS: GrammarLessonMap = {
  "countable-uncountable": lesson(
    EN(
      "First decide whether the noun is countable in this meaning; that decision controls articles, plural forms and quantifiers.",
      "Trước tiên xác định danh từ có đếm được trong nghĩa đang dùng hay không; quyết định này chi phối mạo từ, số nhiều và lượng từ.",
    ),
    {
      aliases: ["countable uncountable", "much many", "a advice", "some information"],
      forms: [
        form(EN("Countable singular", "Đếm được số ít"), "a/an/one + singular noun", "a suggestion"),
        form(EN("Countable plural", "Đếm được số nhiều"), "number/many/few + plural noun", "three suggestions"),
        form(EN("Uncountable", "Không đếm được"), "some/much/little + uncountable noun", "some advice"),
      ],
      uses: [
        use(
          EN("Check the meaning, not just the dictionary word", "Kiểm tra nghĩa đang dùng, không chỉ bản thân từ"),
          EN(
            "Some nouns change countability by meaning: coffee can be a substance or a serving; experience can mean knowledge or an event.",
            "Một số danh từ đổi tính đếm được theo nghĩa: coffee có thể là chất hoặc một phần phục vụ; experience có thể là kinh nghiệm hoặc một trải nghiệm cụ thể.",
          ),
          "We need more experience. / It was an unusual experience.",
        ),
      ],
      comparisons: [
        compare(
          EN("Countable vs uncountable", "Đếm được và không đếm được"),
          {
            label: "Countable",
            example: "many problems / a problem",
            meaning: EN("Can be counted as separate units.", "Có thể đếm thành từng đơn vị."),
          },
          {
            label: "Uncountable",
            example: "much information / some information",
            meaning: EN("Treated as a mass or abstract quantity.", "Được xem như khối lượng hoặc lượng trừu tượng."),
          },
          EN(
            "Do not force a/an or a plural -s onto an uncountable noun unless that meaning becomes countable.",
            "Không ép a/an hoặc -s số nhiều vào danh từ không đếm được trừ khi nghĩa đó thực sự trở thành đếm được.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "an advice / informations",
          "some advice / information",
          EN(
            "Advice and information are normally uncountable in standard English.",
            "Advice và information thường là danh từ không đếm được trong tiếng Anh chuẩn.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Choose: ‘We received ___ useful information.’ (a / some)",
          "Chọn: ‘We received ___ useful information.’ (a / some)",
        ),
        "some",
        EN("Information is normally uncountable.", "Information thường không đếm được."),
      ),
    },
  ),

  "singular-plural": lesson(
    EN(
      "Plural marking belongs to countable nouns; regular -s/-es is only the default, so learn common spelling and irregular patterns.",
      "Dấu số nhiều áp dụng cho danh từ đếm được; -s/-es chỉ là mặc định, vì vậy cần học các quy tắc chính tả và dạng bất quy tắc phổ biến.",
    ),
    {
      aliases: ["plural nouns", "irregular plural", "children", "men women"],
      forms: [
        form(EN("Regular", "Có quy tắc"), "noun + -s/-es", "book → books · box → boxes"),
        form(EN("Spelling change", "Đổi chính tả"), "consonant + y → -ies", "city → cities"),
        form(EN("Irregular", "Bất quy tắc"), "learn as lexical form", "child → children · person → people"),
      ],
      uses: [
        use(
          EN("Make agreement follow number", "Cho hòa hợp theo số"),
          EN(
            "Plural subjects usually take plural verb agreement and plural demonstratives.",
            "Chủ ngữ số nhiều thường đi với động từ số nhiều và demonstrative số nhiều.",
          ),
          "These children are waiting outside.",
        ),
      ],
      comparisons: [
        compare(
          EN("Plural form vs possessive", "Số nhiều và sở hữu"),
          { label: "Plural", example: "the managers", meaning: EN("More than one manager.", "Nhiều hơn một quản lý.") },
          {
            label: "Possessive",
            example: "the manager's office",
            meaning: EN("Office belonging to one manager.", "Văn phòng thuộc một quản lý."),
          },
          EN("An apostrophe does not create a normal plural.", "Dấu nháy đơn không tạo số nhiều thông thường."),
        ),
      ],
      mistakes: [
        mistake(
          "three childs",
          "three children",
          EN("Child has the irregular plural children.", "Child có dạng số nhiều bất quy tắc children."),
        ),
      ],
      quickCheck: quickCheck(
        EN("Pluralize: ‘analysis’", "Chuyển sang số nhiều: ‘analysis’"),
        "analyses",
        EN(
          "Analysis has the Greek-derived plural analyses.",
          "Analysis có dạng số nhiều analyses có nguồn gốc Hy Lạp.",
        ),
      ),
    },
  ),

  "possessive-nouns": lesson(
    EN(
      "Use ’s/s’ when possession or relationship is naturally anchored to a person, animal, organization or time expression; use of when it sounds clearer for things or long phrases.",
      "Dùng ’s/s’ khi quan hệ sở hữu tự nhiên gắn với người, động vật, tổ chức hoặc thời gian; dùng of khi rõ hơn với vật hoặc cụm dài.",
    ),
    {
      aliases: ["possessive s", "apostrophe s", "of possession"],
      forms: [
        form(EN("Singular", "Số ít"), "singular noun + ’s", "the company's strategy"),
        form(EN("Regular plural", "Số nhiều có -s"), "plural noun + ’", "the students' projects"),
        form(EN("Of-phrase", "Cụm of"), "noun + of + noun phrase", "the end of the report"),
      ],
      uses: [
        use(
          EN("Relationship, not only ownership", "Quan hệ, không chỉ sở hữu"),
          EN(
            "Possessive forms also express family, parts, time and association.",
            "Dạng sở hữu còn diễn tả quan hệ gia đình, bộ phận, thời gian và sự liên kết.",
          ),
          "today's meeting · Maya's brother",
        ),
      ],
      comparisons: [
        compare(
          EN("’s vs of", "’s và of"),
          {
            label: "’s",
            example: "the team's decision",
            meaning: EN("Natural with people/groups/organizations.", "Tự nhiên với người/nhóm/tổ chức."),
          },
          {
            label: "of",
            example: "the roof of the building",
            meaning: EN(
              "Often natural for inanimate part–whole relations.",
              "Thường tự nhiên cho quan hệ bộ phận–toàn thể vô tri.",
            ),
          },
          EN(
            "Both can be grammatical; choose the form that keeps the noun phrase natural and easy to process.",
            "Cả hai có thể đúng; chọn dạng giúp cụm danh từ tự nhiên và dễ xử lý.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "the company strategy's",
          "the company's strategy",
          EN(
            "The possessive marker attaches to the possessor, not the possessed noun.",
            "Dấu sở hữu gắn vào chủ sở hữu, không gắn vào danh từ được sở hữu.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN("Rewrite with ’s: ‘the decision of the committee’", "Viết lại với ’s: ‘the decision of the committee’"),
        "the committee's decision",
        EN(
          "Committee is an organization/group, where ’s is natural.",
          "Committee là tổ chức/nhóm nên ’s rất tự nhiên.",
        ),
      ),
    },
  ),

  "compound-nouns": lesson(
    EN(
      "A compound noun packages two or more words as one naming unit; the final noun usually carries the core meaning and plural marking.",
      "Compound noun gói hai hay nhiều từ thành một đơn vị gọi tên; danh từ cuối thường mang nghĩa cốt lõi và dấu số nhiều.",
    ),
    {
      aliases: ["compound noun", "bus stop", "credit card", "noun compounds"],
      forms: [
        form(EN("Noun + noun", "Danh từ + danh từ"), "modifier noun + head noun", "coffee shop · data center"),
        form(EN("Other patterns", "Mẫu khác"), "adjective/verb form + noun", "blackboard · swimming pool"),
        form(EN("Plural", "Số nhiều"), "compound + plural on head", "credit cards · bus stops"),
      ],
      uses: [
        use(
          EN("Treat established compounds as lexical units", "Xem compound quen thuộc như đơn vị từ vựng"),
          EN(
            "Meaning is often more specific than a literal combination of the two words.",
            "Nghĩa thường cụ thể hơn phép cộng nghĩa đen của hai từ.",
          ),
          "a greenhouse ≠ simply any green house",
        ),
      ],
      comparisons: [
        compare(
          EN("Compound vs adjective + noun", "Compound và tính từ + danh từ"),
          {
            label: "Compound",
            example: "a greenhouse",
            meaning: EN("A specific type of building for plants.", "Một loại nhà cụ thể dùng trồng cây."),
          },
          {
            label: "Adjective phrase",
            example: "a green house",
            meaning: EN("Any house whose color is green.", "Bất kỳ ngôi nhà nào có màu xanh."),
          },
          EN(
            "Stress and spelling can differ, but meaning is the safest clue: compounds name a category.",
            "Trọng âm và cách viết có thể khác, nhưng nghĩa là dấu hiệu an toàn nhất: compound gọi tên một loại.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "two coffee shop",
          "two coffee shops",
          EN("The head noun shop takes the plural ending.", "Danh từ trung tâm shop nhận đuôi số nhiều."),
        ),
      ],
      quickCheck: quickCheck(
        EN("Pluralize: ‘credit card’", "Chuyển sang số nhiều: ‘credit card’"),
        "credit cards",
        EN("Card is the head noun, so it takes -s.", "Card là danh từ trung tâm nên nhận -s."),
      ),
    },
  ),

  "noun-modifiers": lesson(
    EN(
      "A noun before another noun classifies the head noun by type, purpose, material or domain; the modifier is usually singular in form.",
      "Danh từ đứng trước một danh từ khác phân loại danh từ trung tâm theo loại, mục đích, vật liệu hoặc lĩnh vực; danh từ bổ nghĩa thường ở dạng số ít.",
    ),
    {
      aliases: ["noun as adjective", "noun modifier", "car door", "data policy"],
      forms: [
        form(EN("Basic", "Cơ bản"), "modifier noun + head noun", "customer support"),
        form(EN("Multiple modifiers", "Nhiều bổ nghĩa"), "noun + noun + head noun", "data privacy policy"),
        form(EN("Plural head", "Danh từ trung tâm số nhiều"), "modifier + plural head", "software companies"),
      ],
      uses: [
        use(
          EN("Classify, don't describe quality", "Phân loại, không mô tả phẩm chất"),
          EN(
            "Noun modifiers answer what kind/purpose/domain, while adjectives often describe a property.",
            "Noun modifier trả lời loại/mục đích/lĩnh vực nào, còn tính từ thường mô tả thuộc tính.",
          ),
          "a security team = a team for security",
        ),
      ],
      comparisons: [
        compare(
          EN("Noun modifier vs possessive", "Danh từ bổ nghĩa và sở hữu"),
          {
            label: "Modifier",
            example: "company policy",
            meaning: EN("A type/domain of policy.", "Loại/lĩnh vực của chính sách."),
          },
          {
            label: "Possessive",
            example: "the company's policy",
            meaning: EN("A policy belonging to a specific company.", "Chính sách thuộc một công ty cụ thể."),
          },
          EN(
            "Modifier compounds often classify generally; possessives identify a relationship to a specific possessor.",
            "Compound bổ nghĩa thường phân loại chung; sở hữu xác định quan hệ với một chủ thể cụ thể.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "a cars factory",
          "a car factory",
          EN(
            "A noun modifier is normally singular even when the meaning involves many cars.",
            "Danh từ bổ nghĩa thường ở dạng số ít dù nghĩa liên quan đến nhiều xe.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Choose the natural phrase: ‘a shoes shop’ or ‘a shoe shop’",
          "Chọn cụm tự nhiên: ‘a shoes shop’ hay ‘a shoe shop’",
        ),
        "a shoe shop",
        EN("The classifying noun modifier is normally singular.", "Danh từ phân loại đứng trước thường ở dạng số ít."),
      ),
    },
  ),

  "complex-noun-phrases": lesson(
    EN(
      "Build a complex noun phrase around one head noun: determiners and premodifiers come before it; complements and relative/prepositional modifiers come after it.",
      "Xây cụm danh từ phức quanh một danh từ trung tâm: từ hạn định và bổ nghĩa trước đứng trước; bổ ngữ, mệnh đề quan hệ và cụm giới từ đứng sau.",
    ),
    {
      aliases: ["complex noun phrase", "noun phrase structure", "premodifier postmodifier"],
      forms: [
        form(
          EN("Skeleton", "Khung"),
          "determiner + premodifiers + HEAD + postmodifiers",
          "the two major policy changes announced yesterday",
        ),
        form(EN("With of-complement", "Với bổ ngữ of"), "HEAD + of + noun phrase", "the impact of higher prices"),
        form(
          EN("With relative clause", "Với mệnh đề quan hệ"),
          "HEAD + relative clause",
          "the report that we discussed",
        ),
      ],
      uses: [
        use(
          EN("Keep the head visible", "Giữ danh từ trung tâm rõ ràng"),
          EN(
            "Dense noun phrases are useful, but listeners must still be able to identify which noun controls agreement and meaning.",
            "Cụm danh từ dày đặc hữu ích, nhưng người đọc vẫn phải xác định được danh từ nào chi phối hòa hợp và nghĩa.",
          ),
          "The rapid growth of online services has changed expectations.",
        ),
      ],
      comparisons: [
        compare(
          EN("Compact noun phrase vs clause", "Cụm danh từ cô đọng và mệnh đề"),
          {
            label: "Noun phrase",
            example: "the recently announced policy changes",
            meaning: EN("Compact, information-dense.", "Cô đọng, mật độ thông tin cao."),
          },
          {
            label: "Clause",
            example: "the policy changes that were announced recently",
            meaning: EN("More explicit and often easier to process.", "Tường minh hơn và thường dễ xử lý hơn."),
          },
          EN(
            "Use compact phrases when clarity survives; expand to a clause when too many modifiers stack up.",
            "Dùng cụm cô đọng khi vẫn rõ; chuyển thành mệnh đề khi quá nhiều bổ nghĩa chồng lên nhau.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "The new yesterday announced policy",
          "The new policy announced yesterday",
          EN(
            "Long participial modifiers are normally clearer after the head noun.",
            "Cụm participle dài thường rõ hơn khi đứng sau danh từ trung tâm.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Identify the head noun: ‘the three important changes to the tax system’",
          "Xác định danh từ trung tâm: ‘the three important changes to the tax system’",
        ),
        "changes",
        EN(
          "Determiners/modifiers surround the head changes.",
          "Các từ hạn định/bổ nghĩa xoay quanh danh từ trung tâm changes.",
        ),
      ),
    },
  ),

  apposition: lesson(
    EN(
      "Apposition places two noun phrases side by side to identify or rename the same referent; punctuation shows whether the added identity is supplementary.",
      "Apposition đặt hai cụm danh từ cạnh nhau để xác định hoặc gọi lại cùng một đối tượng; dấu câu cho biết thông tin bổ sung có mang tính phụ chú hay không.",
    ),
    {
      aliases: ["apposition", "appositive", "noun rename commas"],
      forms: [
        form(
          EN("Supplementary", "Phụ chú"),
          "noun phrase, appositive, ...",
          "Maya, our lead designer, presented the plan.",
        ),
        form(EN("Restrictive identifying", "Xác định cần thiết"), "role/title + name", "my colleague Daniel"),
      ],
      uses: [
        use(
          EN("Add identity efficiently", "Thêm thông tin nhận diện gọn"),
          EN(
            "Use apposition when a second noun phrase can rename the first without a full relative clause.",
            "Dùng apposition khi cụm danh từ thứ hai có thể gọi lại cụm thứ nhất mà không cần mệnh đề quan hệ đầy đủ.",
          ),
          "Hanoi, Vietnam's capital, is expanding rapidly.",
        ),
      ],
      comparisons: [
        compare(
          EN("Apposition vs relative clause", "Apposition và mệnh đề quan hệ"),
          {
            label: "Apposition",
            example: "Lee, the founder, spoke first.",
            meaning: EN("Compact noun-phrase renaming.", "Gọi lại bằng cụm danh từ cô đọng."),
          },
          {
            label: "Relative",
            example: "Lee, who founded the company, spoke first.",
            meaning: EN("Adds a full clause/action.", "Thêm một mệnh đề/hành động đầy đủ."),
          },
          EN(
            "Use apposition for identity or label; use a relative clause when you need a proposition or action.",
            "Dùng apposition cho danh tính/nhãn gọi; dùng mệnh đề quan hệ khi cần một mệnh đề hoặc hành động.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "My manager, Daniel approved it. (Daniel identifies which manager)",
          "My manager Daniel approved it.",
          EN(
            "Do not add one comma when the name is essential to identify the noun; either use no commas or a complete pair for supplementary apposition.",
            "Không dùng một dấu phẩy đơn lẻ khi tên cần thiết để xác định danh từ; hoặc không dùng dấu phẩy, hoặc dùng đủ cặp dấu phẩy cho phần phụ chú.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Add punctuation: ‘Hanoi the capital of Vietnam is a large city.’",
          "Thêm dấu câu: ‘Hanoi the capital of Vietnam is a large city.’",
        ),
        "Hanoi, the capital of Vietnam, is a large city.",
        EN(
          "The appositive is supplementary, so it is enclosed by commas.",
          "Phần appositive là thông tin phụ chú nên được đặt giữa hai dấu phẩy.",
        ),
      ),
    },
  ),

  "indefinite-articles": lesson(
    EN(
      "Use a/an when you introduce one singular countable member of a class and the listener does not yet need to identify exactly which one.",
      "Dùng a/an khi giới thiệu một thành viên số ít đếm được của một loại và người nghe chưa cần xác định chính xác đối tượng nào.",
    ),
    {
      aliases: ["a an", "indefinite article", "an hour", "a university"],
      forms: [
        form(EN("Before consonant sound", "Trước âm phụ âm"), "a + singular countable noun", "a user · a university"),
        form(EN("Before vowel sound", "Trước âm nguyên âm"), "an + singular countable noun", "an hour · an idea"),
      ],
      uses: [
        use(
          EN("Introduce/classify one member", "Giới thiệu/phân loại một thành viên"),
          EN(
            "Use a/an for first mention, profession/classification and one non-specific item.",
            "Dùng a/an cho lần nhắc đầu, nghề nghiệp/phân loại và một đối tượng không xác định cụ thể.",
          ),
          "She's an engineer. I saw a dog outside.",
        ),
      ],
      comparisons: [
        compare(
          EN("A/an vs the", "A/an và the"),
          {
            label: "a/an",
            example: "I saw a dog.",
            meaning: EN(
              "One dog, not yet identifiable to the listener.",
              "Một con chó, người nghe chưa xác định được con nào.",
            ),
          },
          {
            label: "the",
            example: "The dog followed me home.",
            meaning: EN("Now the listener can identify it.", "Lúc này người nghe xác định được đối tượng."),
          },
          EN(
            "Indefinite introduces or classifies; definite points to an identifiable referent.",
            "Mạo từ bất định giới thiệu/phân loại; mạo từ xác định chỉ đối tượng đã nhận diện được.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "an university",
          "a university",
          EN(
            "Choose a/an by sound: university begins with the consonant sound /j/.",
            "Chọn a/an theo âm: university bắt đầu bằng âm phụ âm /j/.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN("Choose a/an: ___ honest answer", "Chọn a/an: ___ honest answer"),
        "an honest answer",
        EN(
          "Honest begins with a vowel sound because h is silent.",
          "Honest bắt đầu bằng âm nguyên âm vì h không được phát âm.",
        ),
      ),
    },
  ),

  "definite-article": lesson(
    EN(
      "Use the when you expect the listener to identify the noun from prior mention, shared situation, uniqueness or a defining modifier.",
      "Dùng the khi người nghe có thể xác định danh từ nhờ lần nhắc trước, ngữ cảnh chung, tính duy nhất hoặc thành phần xác định đi kèm.",
    ),
    {
      aliases: ["the article", "definite article", "when use the"],
      forms: [
        form(EN("Identifiable referent", "Đối tượng xác định được"), "the + noun", "the file you sent"),
        form(EN("Unique/shared", "Duy nhất/ngữ cảnh chung"), "the + unique/shared noun", "the sun · the manager"),
      ],
      uses: [
        use(
          EN("Think identifiable, not merely specific", "Hãy nghĩ ‘xác định được’, không chỉ ‘cụ thể’"),
          EN(
            "The key question is whether speaker and listener can locate the same referent in context.",
            "Câu hỏi chính là người nói và người nghe có xác định cùng một đối tượng trong ngữ cảnh hay không.",
          ),
          "Please close the door. (the door in this room)",
        ),
      ],
      comparisons: [
        compare(
          EN("The vs a/an", "The và a/an"),
          {
            label: "a/an",
            example: "We need a solution.",
            meaning: EN("Any suitable one; not identified.", "Bất kỳ giải pháp phù hợp nào; chưa xác định."),
          },
          {
            label: "the",
            example: "We need the solution you proposed.",
            meaning: EN("A specific identifiable solution.", "Giải pháp cụ thể có thể xác định."),
          },
          EN(
            "Use the only when the listener has enough information to know which referent you mean.",
            "Chỉ dùng the khi người nghe có đủ thông tin để biết bạn đang nói tới đối tượng nào.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "I like the music. (music in general)",
          "I like music.",
          EN(
            "General uncountable/plural categories usually take zero article, not the.",
            "Danh từ không đếm được/số nhiều nói chung thường dùng zero article, không dùng the.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Choose: ‘I opened ___ email you sent yesterday.’ (a / the)",
          "Chọn: ‘I opened ___ email you sent yesterday.’ (a / the)",
        ),
        "the",
        EN("The relative clause identifies exactly which email.", "Mệnh đề quan hệ xác định chính xác email nào."),
      ),
    },
  ),

  "zero-article": lesson(
    EN(
      "Use no article when plural or uncountable nouns refer to a class or substance in general, and in several institutional/name patterns.",
      "Không dùng mạo từ khi danh từ số nhiều hoặc không đếm được nói về một loại/chất nói chung, và trong một số mẫu tên riêng/thể chế.",
    ),
    {
      aliases: ["zero article", "no article", "go to school", "music general"],
      forms: [
        form(EN("General plural", "Số nhiều nói chung"), "Ø + plural noun", "Dogs need exercise."),
        form(EN("General uncountable", "Không đếm được nói chung"), "Ø + uncountable noun", "Information is valuable."),
        form(EN("Institutional use", "Cách dùng thể chế"), "go to Ø school/work/bed", "The children are at school."),
      ],
      uses: [
        use(
          EN("General category vs identified instance", "Loại nói chung và trường hợp xác định"),
          EN(
            "Zero article often means the category/activity itself rather than one identifiable instance.",
            "Zero article thường nói về loại/hoạt động nói chung thay vì một trường hợp xác định.",
          ),
          "She studies economics. / The economics of the project are complex.",
        ),
      ],
      comparisons: [
        compare(
          EN("Zero vs the", "Zero và the"),
          { label: "Zero", example: "Children need sleep.", meaning: EN("Children in general.", "Trẻ em nói chung.") },
          {
            label: "the",
            example: "The children are asleep.",
            meaning: EN("A known group of children.", "Một nhóm trẻ em đã xác định."),
          },
          EN(
            "General category → often zero; identifiable subset → the.",
            "Loại nói chung → thường zero; nhóm xác định → the.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "The life is short. (life in general)",
          "Life is short.",
          EN(
            "Abstract/uncountable nouns used generally normally take zero article.",
            "Danh từ trừu tượng/không đếm được dùng nghĩa chung thường không có mạo từ.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Choose article: ‘___ technology changes quickly.’ (the / Ø)",
          "Chọn mạo từ: ‘___ technology changes quickly.’ (the / Ø)",
        ),
        "Ø (Technology changes quickly.)",
        EN("Technology refers to the field in general.", "Technology chỉ lĩnh vực nói chung."),
      ),
    },
  ),

  demonstratives: lesson(
    EN(
      "This/these point to something psychologically or physically near; that/those point farther away or back to information treated as more distant.",
      "This/these chỉ điều gần về tâm lý hoặc không gian; that/those chỉ điều xa hơn hoặc thông tin được xem là xa hơn trong diễn ngôn.",
    ),
    {
      aliases: ["this that these those", "demonstratives", "near far"],
      forms: [
        form(
          EN("Near singular/plural", "Gần số ít/số nhiều"),
          "this + singular · these + plural",
          "this idea · these ideas",
        ),
        form(
          EN("Far singular/plural", "Xa số ít/số nhiều"),
          "that + singular · those + plural",
          "that issue · those issues",
        ),
      ],
      uses: [
        use(
          EN("Point in conversation as well as space", "Chỉ trong hội thoại cũng như không gian"),
          EN(
            "Demonstratives can introduce or refer back to ideas: this can bring a new point into focus; that can refer back to what was just said.",
            "Demonstrative có thể giới thiệu hoặc nhắc lại ý: this đưa ý mới vào trọng tâm; that có thể chỉ điều vừa được nói.",
          ),
          "That's a good point. This is what I suggest...",
        ),
      ],
      comparisons: [
        compare(
          EN("This vs that in discourse", "This và that trong diễn ngôn"),
          {
            label: "this",
            example: "Listen to this: we got the contract.",
            meaning: EN("Brings upcoming information close/focused.", "Đưa thông tin sắp nói vào gần/trọng tâm."),
          },
          {
            label: "that",
            example: "We got the contract. That's great.",
            meaning: EN("Points back to prior information.", "Chỉ lại thông tin vừa nêu."),
          },
          EN(
            "Distance can be discourse distance, not only physical distance.",
            "Khoảng cách có thể là khoảng cách trong diễn ngôn, không chỉ khoảng cách vật lý.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "this people",
          "these people",
          EN("People is plural, so use these/those.", "People là số nhiều nên dùng these/those."),
        ),
      ],
      quickCheck: quickCheck(
        EN("Choose: ‘___ shoes here are mine.’ (This / These)", "Chọn: ‘___ shoes here are mine.’ (This / These)"),
        "These",
        EN("Shoes is plural and here suggests proximity.", "Shoes là số nhiều và here cho thấy sự gần."),
      ),
    },
  ),

  "some-any-no": lesson(
    EN(
      "Some presents an indefinite amount as available/real; any is neutral or non-assertive; no directly expresses zero quantity.",
      "Some trình bày một lượng bất định như có thật/sẵn có; any trung tính hoặc không khẳng định; no trực tiếp diễn tả lượng bằng 0.",
    ),
    {
      aliases: ["some any no", "some questions", "any negatives"],
      forms: [
        form(EN("Some", "Some"), "some + plural/uncountable noun", "some files · some time"),
        form(EN("Any", "Any"), "any + plural/uncountable noun", "Do you have any questions?"),
        form(EN("No", "No"), "no + noun", "There is no problem."),
      ],
      uses: [
        use(
          EN("Offers and expected-yes questions", "Lời mời và câu hỏi mong đợi ‘có’"),
          EN(
            "Some is common in offers/requests when the speaker treats the thing as likely or available.",
            "Some thường dùng trong lời mời/yêu cầu khi người nói xem đối tượng là có khả năng sẵn có.",
          ),
          "Would you like some coffee?",
        ),
      ],
      comparisons: [
        compare(
          EN("Any vs some in questions", "Any và some trong câu hỏi"),
          {
            label: "any",
            example: "Do you have any milk?",
            meaning: EN("Neutral information question.", "Câu hỏi thông tin trung tính."),
          },
          {
            label: "some",
            example: "Could I have some milk?",
            meaning: EN("Request assuming/expecting availability.", "Lời yêu cầu giả định/kỳ vọng có sẵn."),
          },
          EN(
            "Polarity is a useful guide, but speaker expectation and function also matter.",
            "Khẳng định/phủ định là gợi ý hữu ích, nhưng kỳ vọng và chức năng của người nói cũng quan trọng.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "I don't have no time.",
          "I don't have any time. / I have no time.",
          EN(
            "Standard English normally avoids double negation with don't + no.",
            "Tiếng Anh chuẩn thường tránh phủ định kép don't + no.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN("Choose: ‘Would you like ___ help?’ (some / any)", "Chọn: ‘Would you like ___ help?’ (some / any)"),
        "some",
        EN("Offers commonly use some because availability is assumed.", "Lời mời thường dùng some vì giả định có sẵn."),
      ),
    },
  ),

  "much-many-lot": lesson(
    EN(
      "Choose much with uncountable nouns, many with plural countable nouns, and a lot of with either—especially in ordinary affirmative speech.",
      "Chọn much với danh từ không đếm được, many với danh từ đếm được số nhiều, và a lot of với cả hai—đặc biệt trong câu khẳng định thông dụng.",
    ),
    {
      aliases: ["much many a lot of", "quantity countable uncountable"],
      forms: [
        form(EN("Countable plural", "Đếm được số nhiều"), "many + plural noun", "many users"),
        form(EN("Uncountable", "Không đếm được"), "much + uncountable noun", "much time"),
        form(EN("Both", "Cả hai"), "a lot of + plural/uncountable noun", "a lot of users · a lot of time"),
      ],
      uses: [
        use(
          EN("Register matters", "Sắc thái sử dụng quan trọng"),
          EN(
            "Much/many are common in questions, negatives and formal style; a lot of is very natural in affirmative everyday English.",
            "Much/many phổ biến trong câu hỏi, phủ định và văn phong trang trọng; a lot of rất tự nhiên trong câu khẳng định hằng ngày.",
          ),
          "We have a lot of work today.",
        ),
      ],
      comparisons: [
        compare(
          EN("Much vs many", "Much và many"),
          {
            label: "many",
            example: "How many emails?",
            meaning: EN("Plural countable noun.", "Danh từ đếm được số nhiều."),
          },
          { label: "much", example: "How much time?", meaning: EN("Uncountable noun.", "Danh từ không đếm được.") },
          EN(
            "Countability decides much vs many; a lot of works with both.",
            "Tính đếm được quyết định much hay many; a lot of dùng được với cả hai.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "much people",
          "many people",
          EN("People is plural countable, so use many.", "People là danh từ đếm được số nhiều nên dùng many."),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Choose: ‘We don't have ___ information.’ (many / much)",
          "Chọn: ‘We don't have ___ information.’ (many / much)",
        ),
        "much",
        EN("Information is uncountable.", "Information không đếm được."),
      ),
    },
  ),

  "few-little": lesson(
    EN(
      "Make two decisions: countable or uncountable, then limiting or positive. Few/little mean ‘not much/not enough’; a few/a little mean ‘some, and that amount is useful or available’.",
      "Đưa ra hai quyết định: đếm được hay không đếm được, rồi sắc thái hạn chế hay tích cực. Few/little nghĩa là ‘rất ít/gần như không đủ’; a few/a little nghĩa là ‘có một ít và lượng đó vẫn hữu ích/có sẵn’.",
    ),
    {
      heroFormula: "few / a few + plural countable · little / a little + uncountable",
      aliases: ["few a few little a little", "few vs a few", "little vs a little", "quantifier small amount"],
      forms: [
        form(
          EN("Countable — limiting", "Đếm được — hạn chế"),
          "few + plural countable noun",
          "Few people understood the warning.",
        ),
        form(
          EN("Countable — some available", "Đếm được — vẫn có một ít"),
          "a few + plural countable noun",
          "A few people stayed to help.",
        ),
        form(
          EN("Uncountable — limiting", "Không đếm được — hạn chế"),
          "little + uncountable noun",
          "We have little time left.",
        ),
        form(
          EN("Uncountable — some available", "Không đếm được — vẫn có một ít"),
          "a little + uncountable noun",
          "We have a little time, so let's talk.",
        ),
      ],
      uses: [
        use(
          EN("Choose the noun family first", "Chọn nhóm danh từ trước"),
          EN(
            "Plural countable → few/a few. Uncountable → little/a little.",
            "Đếm được số nhiều → few/a few. Không đếm được → little/a little.",
          ),
          "a few questions · a little information",
        ),
        use(
          EN("Then choose the speaker's viewpoint", "Sau đó chọn góc nhìn của người nói"),
          EN(
            "Without a, the amount is presented as small and insufficient; with a, the speaker highlights that some amount exists.",
            "Không có a, lượng được trình bày là ít và không đủ; có a, người nói nhấn mạnh vẫn có một lượng nhất định.",
          ),
          "Few options remain. / A few options remain.",
        ),
      ],
      comparisons: [
        compare(
          EN("Limiting vs positive small amount", "Ít mang tính hạn chế và một ít mang tính tích cực"),
          {
            label: "few / little",
            example: "We have little time.",
            meaning: EN("Almost none; this is a problem.", "Gần như không còn; đây là vấn đề."),
          },
          {
            label: "a few / a little",
            example: "We have a little time.",
            meaning: EN("Some remains; it may be enough for something.", "Vẫn còn một ít; có thể đủ để làm gì đó."),
          },
          EN(
            "The article a changes the viewpoint: from ‘too little’ to ‘some available’.",
            "Mạo từ a làm đổi góc nhìn: từ ‘quá ít’ sang ‘vẫn có một ít’.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "a few water",
          "a little water",
          EN("Water is uncountable, so use little/a little.", "Water không đếm được nên dùng little/a little."),
        ),
        mistake(
          "I have few friends here, so I won't be lonely. (intended positive meaning)",
          "I have a few friends here, so I won't be lonely.",
          EN(
            "A few presents the small number positively; few emphasizes shortage.",
            "A few trình bày số lượng nhỏ theo hướng tích cực; few nhấn mạnh sự thiếu hụt.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Choose: ‘We still have ___ time, so let's get coffee.’ (little / a little)",
          "Chọn: ‘We still have ___ time, so let's get coffee.’ (little / a little)",
        ),
        "a little",
        EN(
          "The speaker presents the remaining time as enough for an action.",
          "Người nói xem lượng thời gian còn lại là đủ để thực hiện một hành động.",
        ),
      ),
    },
  ),

  "each-every-all": lesson(
    EN(
      "Each looks at members individually, every covers all members one by one as a complete set, and all treats the group or quantity collectively.",
      "Each nhìn từng thành viên riêng lẻ, every bao quát tất cả thành viên theo từng cá thể, còn all nhìn cả nhóm hoặc lượng một cách tập thể.",
    ),
    {
      aliases: ["each every all", "each vs every", "all of"],
      forms: [
        form(EN("Each", "Each"), "each + singular noun / each of + plural", "each student · each of the students"),
        form(EN("Every", "Every"), "every + singular noun", "every student"),
        form(EN("All", "All"), "all + plural/uncountable noun", "all students · all information"),
      ],
      uses: [
        use(
          EN("Choose viewpoint", "Chọn góc nhìn"),
          EN(
            "Each foregrounds individual members; every is distributive but often generalizes across the whole set; all groups them together.",
            "Each nhấn mạnh từng thành viên; every phân phối trên toàn bộ tập hợp; all gom cả nhóm lại.",
          ),
          "Each answer was checked carefully. Every answer must include a reason. All answers were saved.",
        ),
      ],
      comparisons: [
        compare(
          EN("Each vs every", "Each và every"),
          {
            label: "each",
            example: "Each child received a different card.",
            meaning: EN("Individual treatment is salient.", "Nhấn mạnh từng cá thể riêng."),
          },
          {
            label: "every",
            example: "Every child needs support.",
            meaning: EN("General statement covering all members.", "Khái quát bao phủ toàn bộ thành viên."),
          },
          EN(
            "Both take singular nouns, but each is stronger when individual differences/actions matter.",
            "Cả hai đi với danh từ số ít, nhưng each phù hợp hơn khi sự khác biệt/hành động của từng cá thể quan trọng.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "every students",
          "every student",
          EN("Every is followed by a singular countable noun.", "Every đi với danh từ đếm được số ít."),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Choose: ‘___ of the three reports has a different conclusion.’ (Each / Every)",
          "Chọn: ‘___ of the three reports has a different conclusion.’ (Each / Every)",
        ),
        "Each",
        EN(
          "Each of + plural noun is the correct structure and emphasizes individual reports.",
          "Each of + danh từ số nhiều là cấu trúc đúng và nhấn mạnh từng báo cáo.",
        ),
      ),
    },
  ),

  "both-either-neither": lesson(
    EN(
      "For exactly two alternatives: both includes the two, either selects one of the two, and neither excludes both.",
      "Với đúng hai lựa chọn: both bao gồm cả hai, either chọn một trong hai, còn neither loại cả hai.",
    ),
    {
      aliases: ["both either neither", "either of", "neither nor"],
      forms: [
        form(EN("Both", "Both"), "both (of) + plural noun/pronoun", "both options · both of them"),
        form(EN("Either", "Either"), "either (of) + two-item set", "either answer · either of these"),
        form(EN("Neither", "Neither"), "neither (of) + two-item set", "neither option · neither of us"),
      ],
      uses: [
        use(
          EN("Keep the set size in mind", "Luôn nhớ tập hợp có hai phần tử"),
          EN(
            "These forms are designed around a two-way contrast; for larger sets use all/any/none depending on meaning.",
            "Các từ này xoay quanh đối lập hai lựa chọn; với tập lớn hơn dùng all/any/none tùy nghĩa.",
          ),
          "Both routes are safe. Either route will work. Neither route is short.",
        ),
      ],
      comparisons: [
        compare(
          EN("Either vs neither", "Either và neither"),
          {
            label: "either",
            example: "Either answer is acceptable.",
            meaning: EN(
              "One or the other; both are possible choices.",
              "Một trong hai; cả hai đều là lựa chọn có thể.",
            ),
          },
          {
            label: "neither",
            example: "Neither answer is correct.",
            meaning: EN("Not the first and not the second.", "Không phải cái thứ nhất cũng không phải cái thứ hai."),
          },
          EN(
            "Either is non-negative selection; neither already carries negative meaning.",
            "Either là lựa chọn không phủ định; neither tự nó đã mang nghĩa phủ định.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "I don't like neither option.",
          "I like neither option. / I don't like either option.",
          EN(
            "Avoid standard double negation: neither is already negative.",
            "Tránh phủ định kép trong tiếng Anh chuẩn: neither đã mang nghĩa phủ định.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Choose: ‘___ of these two keys will open the door; you can use one or the other.’",
          "Chọn: ‘___ of these two keys will open the door; you can use one or the other.’",
        ),
        "Either",
        EN(
          "Either means one of two alternatives, with both available as choices.",
          "Either nghĩa là một trong hai lựa chọn, cả hai đều có thể được chọn.",
        ),
      ),
    },
  ),

  "other-another": lesson(
    EN(
      "Another means one additional/different singular item; other describes additional/different nouns; the other identifies the remaining one in a known set.",
      "Another nghĩa là thêm/một cái khác ở số ít; other bổ nghĩa cho danh từ thêm/khác; the other xác định cái còn lại trong một tập đã biết.",
    ),
    {
      aliases: ["other another the other", "others", "another one"],
      forms: [
        form(EN("Another", "Another"), "another + singular countable noun", "another idea"),
        form(EN("Other", "Other"), "other + plural/uncountable noun", "other ideas · other information"),
        form(EN("The other", "The other"), "the other + singular/plural noun", "the other option"),
      ],
      uses: [
        use(
          EN("Additional vs remaining identified", "Thêm nữa và phần còn lại đã xác định"),
          EN(
            "Use another/other for non-specific additional alternatives; use the other when the remaining referent is identifiable.",
            "Dùng another/other cho lựa chọn bổ sung không xác định; dùng the other khi đối tượng còn lại đã xác định được.",
          ),
          "Give me another example. I read one report; the other report is still open.",
        ),
      ],
      comparisons: [
        compare(
          EN("Another vs other", "Another và other"),
          {
            label: "another",
            example: "another question",
            meaning: EN("One more singular countable item.", "Thêm một danh từ đếm được số ít."),
          },
          {
            label: "other",
            example: "other questions",
            meaning: EN("Additional/different plural items.", "Các đối tượng số nhiều bổ sung/khác."),
          },
          EN(
            "Another already contains an + other, so it pairs naturally with a singular countable noun.",
            "Another vốn kết hợp an + other nên tự nhiên đi với danh từ đếm được số ít.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "another questions",
          "other questions / another question",
          EN("Another takes a singular countable noun.", "Another đi với danh từ đếm được số ít."),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Complete: ‘This option is too expensive. Let's try ___ one.’",
          "Hoàn thành: ‘This option is too expensive. Let's try ___ one.’",
        ),
        "another",
        EN(
          "You want one different additional option, so another is natural.",
          "Bạn muốn thêm một lựa chọn khác ở số ít nên another phù hợp.",
        ),
      ),
    },
  ),

  "subject-object-pronouns": lesson(
    EN(
      "Pronoun form follows grammatical role: subject forms go before the finite verb; object forms follow verbs and prepositions.",
      "Dạng đại từ phụ thuộc vai trò ngữ pháp: dạng chủ ngữ đứng trước động từ chia thì; dạng tân ngữ đứng sau động từ và giới từ.",
    ),
    {
      aliases: ["subject object pronouns", "I me", "he him", "they them"],
      forms: [
        form(EN("Subject", "Chủ ngữ"), "I/you/he/she/it/we/they + V", "She called me."),
        form(EN("Object", "Tân ngữ"), "V/preposition + me/you/him/her/it/us/them", "I spoke to them."),
      ],
      uses: [
        use(
          EN("Choose by position/function", "Chọn theo vị trí/chức năng"),
          EN(
            "Meaning/person stays the same while the form changes to mark subject or object role.",
            "Người/vật được nói tới giữ nguyên nhưng hình thức thay đổi để đánh dấu vai trò chủ ngữ hay tân ngữ.",
          ),
          "They invited us. We invited them.",
        ),
      ],
      comparisons: [
        compare(
          EN("Subject vs object form", "Dạng chủ ngữ và tân ngữ"),
          {
            label: "Subject",
            example: "He and I agreed.",
            meaning: EN("Performs the finite verb role.", "Thực hiện vai trò chủ ngữ của động từ chia thì."),
          },
          {
            label: "Object",
            example: "She spoke to him and me.",
            meaning: EN("Follows verb/preposition.", "Đứng sau động từ/giới từ."),
          },
          EN(
            "Remove coordinated names mentally if unsure: ‘She spoke to me’ reveals the correct form.",
            "Nếu phân vân, tạm bỏ phần phối hợp: ‘She spoke to me’ sẽ cho thấy dạng đúng.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "Me and him went home.",
          "He and I went home.",
          EN("As subjects, use subject pronoun forms.", "Ở vai trò chủ ngữ, dùng dạng đại từ chủ ngữ."),
        ),
      ],
      quickCheck: quickCheck(
        EN("Choose: ‘The manager called Maya and ___.’ (I / me)", "Chọn: ‘The manager called Maya and ___.’ (I / me)"),
        "me",
        EN("The pronoun is the object of called.", "Đại từ là tân ngữ của called."),
      ),
    },
  ),

  "possessive-pronouns": lesson(
    EN(
      "Possessive adjectives/determiners stand before a noun; possessive pronouns replace the whole possessed noun phrase.",
      "Possessive adjective/determiner đứng trước danh từ; possessive pronoun thay thế cả cụm danh từ sở hữu.",
    ),
    {
      aliases: ["my mine", "your yours", "possessive adjective pronoun"],
      forms: [
        form(EN("Before noun", "Trước danh từ"), "my/your/his/her/its/our/their + noun", "This is our plan."),
        form(EN("Standalone", "Đứng độc lập"), "mine/yours/his/hers/ours/theirs", "This plan is ours."),
      ],
      uses: [
        use(
          EN("Avoid repeating the noun", "Tránh lặp danh từ"),
          EN(
            "Use a possessive pronoun when the possessed thing is already clear from context.",
            "Dùng possessive pronoun khi vật được sở hữu đã rõ trong ngữ cảnh.",
          ),
          "Your laptop is faster than mine.",
        ),
      ],
      comparisons: [
        compare(
          EN("My vs mine", "My và mine"),
          { label: "my", example: "my laptop", meaning: EN("Must modify a noun.", "Phải bổ nghĩa cho danh từ.") },
          {
            label: "mine",
            example: "The laptop is mine.",
            meaning: EN("Stands without a following noun.", "Đứng độc lập, không có danh từ theo sau."),
          },
          EN(
            "If a noun follows immediately, use the determiner form; if the noun is omitted, use the pronoun form.",
            "Nếu có danh từ ngay sau, dùng dạng determiner; nếu danh từ được lược, dùng dạng pronoun.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "This is mine laptop.",
          "This is my laptop.",
          EN(
            "Mine cannot directly modify a following noun.",
            "Mine không thể trực tiếp bổ nghĩa cho danh từ theo sau.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Choose: ‘Their office is larger than ___.’ (our / ours)",
          "Chọn: ‘Their office is larger than ___.’ (our / ours)",
        ),
        "ours",
        EN(
          "The noun office is omitted after the possessive form, so use the pronoun ours.",
          "Danh từ office được lược sau dạng sở hữu nên dùng pronoun ours.",
        ),
      ),
    },
  ),

  "reflexive-pronouns": lesson(
    EN(
      "Use a reflexive pronoun when subject and object refer to the same participant, or to add emphasis to a noun/pronoun already present.",
      "Dùng reflexive pronoun khi chủ ngữ và tân ngữ cùng chỉ một đối tượng, hoặc để nhấn mạnh một danh từ/đại từ đã xuất hiện.",
    ),
    {
      aliases: ["myself yourself himself", "reflexive pronoun", "by myself"],
      forms: [
        form(
          EN("Same subject/object", "Chủ ngữ và tân ngữ cùng đối tượng"),
          "S + V + reflexive pronoun",
          "She taught herself Spanish.",
        ),
        form(EN("Emphasis", "Nhấn mạnh"), "noun/pronoun + reflexive", "I fixed it myself."),
        form(EN("Alone", "Một mình"), "by + reflexive", "He travelled by himself."),
      ],
      uses: [
        use(
          EN("Check whether roles co-refer", "Kiểm tra hai vai trò có cùng tham chiếu"),
          EN(
            "Reflexives are required with some same-participant object patterns, but English does not use them after every verb as some languages do.",
            "Reflexive bắt buộc trong một số cấu trúc tân ngữ cùng chủ thể, nhưng tiếng Anh không dùng sau mọi động từ như một số ngôn ngữ khác.",
          ),
          "He cut himself. / He relaxed.",
        ),
      ],
      comparisons: [
        compare(
          EN("Object pronoun vs reflexive", "Đại từ tân ngữ và reflexive"),
          { label: "object", example: "She blamed him.", meaning: EN("Two different people.", "Hai người khác nhau.") },
          {
            label: "reflexive",
            example: "She blamed herself.",
            meaning: EN("Same person as subject.", "Cùng người với chủ ngữ."),
          },
          EN(
            "Use reflexive only when the object refers back to the relevant subject or for deliberate emphasis.",
            "Chỉ dùng reflexive khi tân ngữ quay lại chỉ chủ ngữ liên quan hoặc để nhấn mạnh có chủ ý.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "Please contact myself tomorrow.",
          "Please contact me tomorrow.",
          EN(
            "Myself is not a formal substitute for me; there is no subject I for it to refer back to here.",
            "Myself không phải dạng trang trọng thay cho me; ở đây không có chủ ngữ I để nó quay lại tham chiếu.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Choose: ‘They introduced ___ to the new team.’ (them / themselves)",
          "Chọn: ‘They introduced ___ to the new team.’ (them / themselves)",
        ),
        "themselves",
        EN(
          "The people introducing and being introduced are the same subject group.",
          "Nhóm người thực hiện và được giới thiệu là cùng một chủ ngữ.",
        ),
      ),
    },
  ),

  "reciprocal-pronouns": lesson(
    EN(
      "Each other and one another express a two-way or mutual relationship: A acts toward B and B acts toward A.",
      "Each other và one another diễn tả quan hệ hai chiều/tương hỗ: A tác động tới B và B tác động tới A.",
    ),
    {
      aliases: ["each other", "one another", "reciprocal pronoun"],
      forms: [
        form(
          EN("Reciprocal object", "Tân ngữ tương hỗ"),
          "plural subject + V + each other/one another",
          "The two teams help each other.",
        ),
        form(EN("Possessive", "Sở hữu"), "each other's / one another's + noun", "They read each other's reports."),
      ],
      uses: [
        use(
          EN("Encode mutual action compactly", "Diễn tả hành động tương hỗ gọn"),
          EN(
            "Use reciprocal forms instead of repeating two mirrored clauses.",
            "Dùng dạng tương hỗ thay vì lặp hai mệnh đề đối xứng.",
          ),
          "Maya supports Lee and Lee supports Maya. → They support each other.",
        ),
      ],
      comparisons: [
        compare(
          EN("Reciprocal vs reflexive", "Tương hỗ và phản thân"),
          {
            label: "each other",
            example: "They looked at each other.",
            meaning: EN("A looked at B; B looked at A.", "A nhìn B; B nhìn A."),
          },
          {
            label: "themselves",
            example: "They looked at themselves.",
            meaning: EN("Each looked at their own reflection/person.", "Mỗi người nhìn chính mình."),
          },
          EN(
            "Reciprocal connects different members; reflexive sends the action back to the same participant.",
            "Reciprocal nối các thành viên khác nhau; reflexive đưa hành động quay lại chính đối tượng đó.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "They helped themselves with the project. (intended: helped one another)",
          "They helped each other with the project.",
          EN(
            "The intended meaning is mutual help, so use a reciprocal form.",
            "Ý muốn nói là giúp lẫn nhau nên dùng dạng tương hỗ.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Choose: ‘The partners trust ___.’ (themselves / each other)",
          "Chọn: ‘The partners trust ___.’ (themselves / each other)",
        ),
        "each other",
        EN(
          "The natural intended meaning is mutual trust between the partners.",
          "Nghĩa tự nhiên là sự tin tưởng lẫn nhau giữa các đối tác.",
        ),
      ),
    },
  ),

  "indefinite-pronouns": lesson(
    EN(
      "Indefinite pronouns refer without naming a specific person or thing; forms built with some-, any-, no- and every- follow polarity and meaning patterns similar to determiners.",
      "Indefinite pronoun tham chiếu mà không nêu người/vật cụ thể; các dạng some-, any-, no-, every- tuân theo mô hình nghĩa và khẳng định/phủ định tương tự determiner.",
    ),
    {
      aliases: ["someone anyone nobody everyone", "something anything nothing"],
      forms: [
        form(EN("People", "Người"), "someone/anyone/no one/everyone", "Someone is waiting outside."),
        form(EN("Things", "Vật/sự việc"), "something/anything/nothing/everything", "Did you hear anything?"),
        form(EN("Agreement", "Hòa hợp"), "indefinite pronoun + singular verb", "Everyone is ready."),
      ],
      uses: [
        use(
          EN("Unknown or deliberately unspecified referent", "Đối tượng chưa biết hoặc cố ý không nêu"),
          EN(
            "Use these forms when identity is not known, not important or meant to be general.",
            "Dùng các dạng này khi danh tính chưa biết, không quan trọng hoặc muốn nói chung.",
          ),
          "Someone left their umbrella here.",
        ),
      ],
      comparisons: [
        compare(
          EN("Someone vs anyone", "Someone và anyone"),
          {
            label: "someone",
            example: "Someone called you.",
            meaning: EN("Speaker asserts that a person exists.", "Người nói khẳng định có một người."),
          },
          {
            label: "anyone",
            example: "Did anyone call?",
            meaning: EN("Open/non-assertive possibility.", "Khả năng mở/không khẳng định."),
          },
          EN(
            "Polarity and speaker expectation guide some-/any- choice.",
            "Tính khẳng định/phủ định và kỳ vọng của người nói định hướng lựa chọn some-/any-.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "Everyone are ready.",
          "Everyone is ready.",
          EN(
            "Everyone is grammatically singular even though it refers to multiple people.",
            "Everyone về ngữ pháp là số ít dù chỉ nhiều người.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Choose: ‘I didn't see ___ in the room.’ (someone / anyone)",
          "Chọn: ‘I didn't see ___ in the room.’ (someone / anyone)",
        ),
        "anyone",
        EN("A neutral negative clause normally uses any-.", "Mệnh đề phủ định trung tính thường dùng any-."),
      ),
    },
  ),

  "relative-pronouns": lesson(
    EN(
      "Choose a relative pronoun by the antecedent and its grammatical role inside the relative clause: person, thing, possession or object.",
      "Chọn relative pronoun theo tiền ngữ và vai trò ngữ pháp của nó trong mệnh đề quan hệ: người, vật, sở hữu hay tân ngữ.",
    ),
    {
      aliases: ["who which that whose whom", "relative pronoun"],
      forms: [
        form(EN("People", "Người"), "who/that + clause", "the person who called"),
        form(EN("Things", "Vật"), "which/that + clause", "the file that disappeared"),
        form(EN("Possession", "Sở hữu"), "whose + noun + clause", "a company whose sales grew"),
      ],
      uses: [
        use(
          EN("Check role inside the relative clause", "Kiểm tra vai trò bên trong mệnh đề quan hệ"),
          EN(
            "Subject relatives cannot be omitted; object relatives can often be omitted in defining clauses.",
            "Relative pronoun làm chủ ngữ không thể lược; làm tân ngữ thường có thể lược trong defining clause.",
          ),
          "The book (that) I bought / The book that arrived",
        ),
      ],
      comparisons: [
        compare(
          EN("Who vs whom", "Who và whom"),
          {
            label: "who",
            example: "the person who called",
            meaning: EN(
              "Normal subject form; also common informally for objects.",
              "Dạng chủ ngữ chuẩn; cũng rất phổ biến cho tân ngữ trong văn nói.",
            ),
          },
          {
            label: "whom",
            example: "the person to whom I spoke",
            meaning: EN(
              "Formal object form, especially after a preposition.",
              "Dạng tân ngữ trang trọng, đặc biệt sau giới từ.",
            ),
          },
          EN(
            "In everyday English, who often replaces object whom unless a formal preposition-fronting structure is used.",
            "Trong tiếng Anh hằng ngày, who thường thay whom ở vai trò tân ngữ trừ cấu trúc trang trọng đưa giới từ lên trước.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "the person which called",
          "the person who called",
          EN(
            "Use who/that for people in a defining relative clause.",
            "Dùng who/that cho người trong defining relative clause.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Choose: ‘the designer ___ laptop was stolen’ (who / whose)",
          "Chọn: ‘the designer ___ laptop was stolen’ (who / whose)",
        ),
        "whose",
        EN("The relative word expresses possession of laptop.", "Từ quan hệ diễn tả quan hệ sở hữu với laptop."),
      ),
    },
  ),

  "one-ones": lesson(
    EN(
      "One/ones replace a countable noun that is already recoverable, letting you keep new modifiers without repeating the noun.",
      "One/ones thay thế danh từ đếm được đã rõ trong ngữ cảnh, cho phép giữ các bổ nghĩa mới mà không lặp danh từ.",
    ),
    {
      aliases: ["one ones substitution", "the red one", "which ones"],
      forms: [
        form(EN("Singular", "Số ít"), "determiner/adjective + one", "the cheaper one"),
        form(EN("Plural", "Số nhiều"), "determiner/adjective + ones", "the blue ones"),
      ],
      uses: [
        use(
          EN("Avoid repeating a countable noun", "Tránh lặp danh từ đếm được"),
          EN(
            "Use one/ones when the noun category is clear but you need to distinguish which member(s).",
            "Dùng one/ones khi loại danh từ đã rõ nhưng cần phân biệt đối tượng nào.",
          ),
          "I prefer the smaller screen, not the larger one.",
        ),
      ],
      comparisons: [
        compare(
          EN("One/ones vs it/they", "One/ones và it/they"),
          {
            label: "one/ones",
            example: "I need a charger. Do you have a spare one?",
            meaning: EN("Another member of the same type.", "Một thành viên khác cùng loại."),
          },
          {
            label: "it",
            example: "I found my charger. It was under the desk.",
            meaning: EN("The same specific item.", "Chính đối tượng cụ thể đã nói tới."),
          },
          EN(
            "One substitutes a noun category; it refers back to the same referent.",
            "One thay thế loại danh từ; it tham chiếu lại đúng đối tượng đó.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "I like the red. (meaning: red shirt)",
          "I like the red one.",
          EN(
            "An adjective normally needs one/ones when it stands for a countable noun in this pattern.",
            "Tính từ thường cần one/ones khi thay cho danh từ đếm được trong mẫu này.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Complete: ‘These shoes are too small. Do you have larger ___?’",
          "Hoàn thành: ‘These shoes are too small. Do you have larger ___?’",
        ),
        "ones",
        EN("Shoes is plural, so use ones.", "Shoes là số nhiều nên dùng ones."),
      ),
    },
  ),
};

export const ESSENTIAL_GRAMMAR_LESSONS: GrammarLessonMap = Object.freeze({
  ...SENTENCE_LESSONS,
  ...NOUN_REFERENCE_LESSONS,
});
