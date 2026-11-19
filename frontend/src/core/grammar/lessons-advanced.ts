import { compare, form, lesson, mistake, quickCheck, text, use } from "./lesson-builders";
import type { GrammarLessonMap } from "./types";

const EN = text;

const AGREEMENT_INFORMATION_LESSONS: GrammarLessonMap = {
  "subject-verb-agreement": lesson(
    EN(
      "Agreement follows the grammatical head of the subject, not the nearest noun; complex subjects require you to identify that head before choosing the verb form.",
      "Hòa hợp chủ-vị theo danh từ trung tâm của chủ ngữ, không theo danh từ gần động từ nhất; với chủ ngữ phức cần xác định hạt nhân trước khi chọn dạng động từ.",
    ),
    {
      aliases: ["subject verb agreement", "singular plural verb", "each of", "a number of"],
      forms: [
        form(
          EN("Singular head", "Hạt nhân số ít"),
          "singular subject + singular finite verb",
          "The list of issues is long.",
        ),
        form(
          EN("Plural head", "Hạt nhân số nhiều"),
          "plural subject + plural finite verb",
          "The issues on the list are urgent.",
        ),
        form(
          EN("Indefinite singular", "Bất định số ít"),
          "each/everyone/someone + singular verb",
          "Everyone is ready.",
        ),
      ],
      uses: [
        use(
          EN("Find the head, ignore interrupting phrases", "Tìm hạt nhân, bỏ qua cụm chen giữa"),
          EN(
            "Prepositional phrases, relative clauses and other modifiers can contain plural nouns that do not control the main verb.",
            "Cụm giới từ, mệnh đề quan hệ và bổ nghĩa khác có thể chứa danh từ số nhiều nhưng không chi phối động từ chính.",
          ),
          "The quality of the results has improved.",
        ),
      ],
      comparisons: [
        compare(
          EN("A number of vs the number of", "A number of và the number of"),
          {
            label: "a number of",
            example: "A number of users are waiting.",
            meaning: EN("Means several; plural agreement.", "Nghĩa là nhiều người; dùng động từ số nhiều."),
          },
          {
            label: "the number of",
            example: "The number of users is rising.",
            meaning: EN("The head is number; singular agreement.", "Hạt nhân là number; dùng động từ số ít."),
          },
          EN(
            "Agreement follows the grammatical head and construction, not simply the closest plural noun.",
            "Hòa hợp theo hạt nhân/cấu trúc ngữ pháp, không chỉ theo danh từ số nhiều gần nhất.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "The quality of the reports are improving.",
          "The quality of the reports is improving.",
          EN("Quality is the singular head of the subject phrase.", "Quality là hạt nhân số ít của cụm chủ ngữ."),
        ),
      ],
      quickCheck: quickCheck(
        EN("Choose: ‘Each of the options ___ valid.’ (is / are)", "Chọn: ‘Each of the options ___ valid.’ (is / are)"),
        "is",
        EN("Each is grammatically singular.", "Each về ngữ pháp là số ít."),
      ),
    },
  ),

  "there-is-are": lesson(
    EN(
      "Existential there introduces a new entity into the discourse; the following noun phrase carries the real content, while there fills the subject position.",
      "Existential there giới thiệu một thực thể mới vào diễn ngôn; cụm danh từ theo sau mang nội dung chính, còn there lấp vị trí chủ ngữ ngữ pháp.",
    ),
    {
      aliases: ["there is there are", "existential there", "there was were"],
      forms: [
        form(EN("Present", "Hiện tại"), "There is/are + noun phrase", "There is a problem. / There are two problems."),
        form(EN("Past", "Quá khứ"), "There was/were + noun phrase", "There were several delays."),
        form(
          EN("With modal/perfect", "Với modal/perfect"),
          "There + modal/have + be + noun phrase",
          "There may be another option.",
        ),
      ],
      uses: [
        use(
          EN("Present new information", "Giới thiệu thông tin mới"),
          EN(
            "Existential there is useful when the important message is that something exists or occurs, rather than what a known subject does.",
            "Existential there hữu ích khi thông tin quan trọng là một thứ tồn tại/xảy ra, thay vì một chủ ngữ đã biết làm gì.",
          ),
          "There was a sudden change in demand.",
        ),
      ],
      comparisons: [
        compare(
          EN("There is vs it is", "There is và it is"),
          {
            label: "there is",
            example: "There is a meeting at three.",
            meaning: EN("Introduces existence of a meeting.", "Giới thiệu sự tồn tại của cuộc họp."),
          },
          {
            label: "it is",
            example: "It is three o'clock.",
            meaning: EN(
              "Dummy it expresses time/weather/conditions.",
              "Dummy it diễn tả thời gian/thời tiết/điều kiện.",
            ),
          },
          EN(
            "Use there to introduce existence; use dummy it for impersonal descriptions such as time or weather.",
            "Dùng there để giới thiệu sự tồn tại; dùng dummy it cho mô tả vô nhân xưng như thời gian/thời tiết.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "There is many reasons.",
          "There are many reasons.",
          EN(
            "In standard careful English, the verb agrees with the following plural noun phrase.",
            "Trong tiếng Anh chuẩn cẩn trọng, động từ hòa hợp với cụm danh từ số nhiều theo sau.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Choose: ‘___ a few things we need to discuss.’ (There are / It is)",
          "Chọn: ‘___ a few things we need to discuss.’ (There are / It is)",
        ),
        "There are",
        EN("The sentence introduces the existence of several things.", "Câu giới thiệu sự tồn tại của một số vấn đề."),
      ),
    },
  ),

  "dummy-it": lesson(
    EN(
      "Dummy it fills the subject position when English expresses weather, time, distance or postpones a heavy clause to the end.",
      "Dummy it lấp vị trí chủ ngữ khi tiếng Anh diễn tả thời tiết, thời gian, khoảng cách hoặc đẩy một mệnh đề nặng xuống cuối câu.",
    ),
    {
      aliases: ["dummy it", "it is raining", "it is important to", "extraposition"],
      forms: [
        form(
          EN("Weather/time/distance", "Thời tiết/thời gian/khoảng cách"),
          "It + be/verb + expression",
          "It's raining. / It's five kilometres away.",
        ),
        form(
          EN("Extraposed infinitive", "Đẩy to-infinitive xuống cuối"),
          "It + be + adjective + to V",
          "It's important to back up your data.",
        ),
        form(
          EN("Extraposed clause", "Đẩy mệnh đề xuống cuối"),
          "It + be + adjective + that-clause",
          "It's clear that demand is falling.",
        ),
      ],
      uses: [
        use(
          EN("Keep heavy information later", "Để thông tin nặng ở cuối"),
          EN(
            "It can make a sentence easier to process by postponing an infinitive or that-clause that would otherwise be a long subject.",
            "It giúp câu dễ xử lý hơn bằng cách đẩy to-infinitive hoặc that-clause dài từ vị trí chủ ngữ xuống cuối.",
          ),
          "To finish today is difficult. → It's difficult to finish today.",
        ),
      ],
      comparisons: [
        compare(
          EN("Dummy it vs referential it", "Dummy it và it có tham chiếu"),
          {
            label: "dummy",
            example: "It's raining.",
            meaning: EN("It refers to nothing specific.", "It không chỉ đối tượng cụ thể nào."),
          },
          {
            label: "referential",
            example: "I bought a laptop. It's fast.",
            meaning: EN("It refers back to laptop.", "It tham chiếu lại laptop."),
          },
          EN(
            "Ask whether it points to a real noun/referent; if not, it may be a dummy subject.",
            "Hỏi it có chỉ một danh từ/đối tượng thực hay không; nếu không, nó có thể là dummy subject.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "Is raining today.",
          "It is raining today.",
          EN(
            "English normally requires an overt grammatical subject, so weather clauses use dummy it.",
            "Tiếng Anh thường cần chủ ngữ ngữ pháp hiển thị nên câu thời tiết dùng dummy it.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Rewrite naturally: ‘To understand this rule is useful.’",
          "Viết tự nhiên hơn: ‘To understand this rule is useful.’",
        ),
        "It is useful to understand this rule.",
        EN(
          "Dummy it allows the heavier infinitive clause to appear later.",
          "Dummy it cho phép cụm to-infinitive nặng đứng ở cuối.",
        ),
      ),
    },
  ),

  "pronoun-reference": lesson(
    EN(
      "A pronoun should point to one clear antecedent whose number, person and meaning fit; ambiguity grows when several possible antecedents are nearby.",
      "Đại từ nên chỉ về một tiền ngữ rõ ràng có số, ngôi và nghĩa phù hợp; mơ hồ tăng khi có nhiều tiền ngữ khả dĩ ở gần.",
    ),
    {
      aliases: ["pronoun reference", "antecedent", "ambiguous pronoun", "this it they"],
      forms: [
        form(
          EN("Clear antecedent", "Tiền ngữ rõ"),
          "noun phrase ... pronoun",
          "Maya updated the report because she found an error.",
        ),
        form(
          EN("Demonstrative reference", "Tham chiếu bằng demonstrative"),
          "this/that + summary noun",
          "Costs rose sharply. This increase affected demand.",
        ),
      ],
      uses: [
        use(
          EN("Repeat a noun when clarity beats elegance", "Lặp danh từ khi rõ ràng quan trọng hơn tránh lặp"),
          EN(
            "Avoid pronouns when the reader could reasonably connect them to more than one noun.",
            "Tránh đại từ khi người đọc có thể hợp lý nối nó với nhiều danh từ khác nhau.",
          ),
          "When Maya spoke to Lina, Maya was upset. (clearer than an ambiguous she)",
        ),
      ],
      comparisons: [
        compare(
          EN("Bare this vs this + noun", "This đứng một mình và this + danh từ"),
          {
            label: "bare this",
            example: "Sales fell. This surprised us.",
            meaning: EN(
              "Can refer to the whole previous proposition but may be vague.",
              "Có thể chỉ toàn bộ mệnh đề trước nhưng đôi khi mơ hồ.",
            ),
          },
          {
            label: "summary noun",
            example: "Sales fell. This decline surprised us.",
            meaning: EN("Names the relation explicitly.", "Gọi rõ quan hệ bằng danh từ."),
          },
          EN(
            "In formal or dense writing, a summary noun often improves reference clarity.",
            "Trong văn viết trang trọng hoặc dày thông tin, summary noun thường giúp tham chiếu rõ hơn.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "When Anna called Maria, she was driving.",
          "When Anna called Maria, Anna was driving. / Maria was driving when Anna called her.",
          EN(
            "She has two plausible antecedents, so the sentence is ambiguous.",
            "She có hai tiền ngữ khả dĩ nên câu mơ hồ.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Improve clarity: ‘The report criticized the policy, and this was surprising.’",
          "Làm rõ: ‘The report criticized the policy, and this was surprising.’",
        ),
        "The report criticized the policy, and this criticism was surprising.",
        EN(
          "The summary noun criticism makes the intended reference explicit.",
          "Summary noun criticism làm tham chiếu dự định trở nên rõ ràng.",
        ),
      ),
    },
  ),

  parallelism: lesson(
    EN(
      "Parallel structure gives coordinated or compared ideas matching grammatical shapes, making the logical relationship easier to see.",
      "Cấu trúc song song cho các ý được phối hợp/so sánh hình thức ngữ pháp tương ứng, giúp quan hệ logic dễ nhận ra.",
    ),
    {
      aliases: ["parallel structure", "parallelism", "not only but also", "lists grammar"],
      forms: [
        form(
          EN("List", "Danh sách"),
          "V-ing + V-ing + V-ing / to V + to V + to V",
          "planning, testing and documenting",
        ),
        form(EN("Paired comparison", "Cặp so sánh"), "X ... and/but ... X", "to reduce cost and improve quality"),
        form(EN("Correlative pair", "Liên từ tương liên"), "not only X but also X", "not only faster but also safer"),
      ],
      uses: [
        use(
          EN("Make the logic visible", "Làm logic hiển thị rõ"),
          EN(
            "Parallel syntax reduces processing load because readers can predict the structure of the next coordinated element.",
            "Cú pháp song song giảm tải xử lý vì người đọc có thể dự đoán cấu trúc của thành phần phối hợp tiếp theo.",
          ),
          "The role requires analysing data, writing reports and presenting findings.",
        ),
      ],
      comparisons: [
        compare(
          EN("Parallel vs mixed", "Song song và pha trộn"),
          {
            label: "parallel",
            example: "She likes reading and swimming.",
            meaning: EN("Both coordinated items use -ing forms.", "Hai thành phần đều dùng dạng -ing."),
          },
          {
            label: "mixed",
            example: "She likes reading and to swim.",
            meaning: EN(
              "Meaning is understandable but the structure is unnecessarily uneven.",
              "Nghĩa hiểu được nhưng cấu trúc không đồng đều không cần thiết.",
            ),
          },
          EN(
            "When ideas have equal logical status, give them equal grammatical form unless a meaning difference requires otherwise.",
            "Khi các ý có địa vị logic ngang nhau, hãy cho chúng hình thức ngữ pháp tương ứng trừ khi khác biệt nghĩa yêu cầu khác.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "The job involves writing reports, data analysis and presenting results.",
          "The job involves writing reports, analysing data and presenting results.",
          EN(
            "All list items should share the same grammatical form.",
            "Các mục trong danh sách nên cùng dạng ngữ pháp.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Make parallel: ‘We want to cut costs and improving quality.’",
          "Làm song song: ‘We want to cut costs and improving quality.’",
        ),
        "We want to cut costs and improve quality.",
        EN(
          "Both coordinated verbs follow want to and use the base form.",
          "Hai động từ phối hợp cùng theo want to và dùng dạng nguyên mẫu.",
        ),
      ),
    },
  ),

  "end-focus": lesson(
    EN(
      "English often places newer, more important or heavier information later in the clause, while familiar/light information comes earlier.",
      "Tiếng Anh thường đặt thông tin mới, quan trọng hoặc nặng hơn về cuối mệnh đề, còn thông tin quen/nhẹ hơn đứng trước.",
    ),
    {
      aliases: ["end focus", "end weight", "information structure", "heavy clause end"],
      forms: [
        form(
          EN("Given → new", "Thông tin đã biết → thông tin mới"),
          "given subject/topic + predicate + new focus",
          "The main problem is the lack of reliable data.",
        ),
        form(
          EN("Heavy element later", "Thành phần nặng đứng sau"),
          "light material + heavy clause/phrase",
          "It surprised us that the market recovered so quickly.",
        ),
        form(
          EN("There-construction", "Cấu trúc there"),
          "There + be + new noun phrase",
          "There was a major error in the report.",
        ),
      ],
      uses: [
        use(
          EN("Design the sentence for processing", "Thiết kế câu để dễ xử lý"),
          EN(
            "Writers can use dummy it, existential there, passive voice or ordering choices to keep long/new material toward the end.",
            "Người viết có thể dùng dummy it, existential there, bị động hoặc trật tự từ để giữ thông tin dài/mới ở cuối.",
          ),
          "It's clear that the system needs a redesign.",
        ),
      ],
      comparisons: [
        compare(
          EN("Heavy subject vs extraposition", "Chủ ngữ nặng và extraposition"),
          {
            label: "heavy first",
            example: "That demand fell so quickly was surprising.",
            meaning: EN("Grammatical but processing-heavy.", "Đúng ngữ pháp nhưng khó xử lý hơn."),
          },
          {
            label: "end-weight",
            example: "It was surprising that demand fell so quickly.",
            meaning: EN("Light dummy subject, heavy clause later.", "Chủ ngữ giả nhẹ, mệnh đề nặng ở sau."),
          },
          EN(
            "End-weight is a preference for clarity, not a ban on long subjects.",
            "End-weight là xu hướng ưu tiên vì rõ ràng, không phải cấm chủ ngữ dài.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "That we must redesign the whole onboarding flow is obvious to everyone. (overly heavy neutral prose)",
          "It is obvious to everyone that we must redesign the whole onboarding flow.",
          EN(
            "Extraposition often makes a long clausal subject easier to process in neutral prose.",
            "Extraposition thường giúp chủ ngữ mệnh đề dài dễ xử lý hơn trong văn phong trung tính.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Rewrite with end weight: ‘That the launch was delayed surprised investors.’",
          "Viết lại theo end weight: ‘That the launch was delayed surprised investors.’",
        ),
        "It surprised investors that the launch was delayed.",
        EN("Dummy it moves the heavy that-clause to the end.", "Dummy it đưa mệnh đề that nặng xuống cuối."),
      ),
    },
  ),
};

const ADVANCED_LESSONS: GrammarLessonMap = {
  "negative-inversion": lesson(
    EN(
      "When a negative or restrictive expression is fronted for emphasis, formal English often inverts the auxiliary and subject as it does in questions.",
      "Khi biểu thức phủ định hoặc hạn chế được đưa lên đầu để nhấn mạnh, tiếng Anh trang trọng thường đảo trợ động từ và chủ ngữ như trong câu hỏi.",
    ),
    {
      aliases: ["negative inversion", "never have I", "rarely do", "not only did"],
      forms: [
        form(
          EN("With existing auxiliary", "Đã có trợ động từ"),
          "negative phrase + auxiliary + S + V",
          "Never have I seen such a result.",
        ),
        form(EN("Do-support", "Do-support"), "negative phrase + do/does/did + S + V1", "Rarely does the system fail."),
        form(
          EN("Not until/only then", "Not until/only then"),
          "fronted restrictive phrase + inversion",
          "Only then did we understand the risk.",
        ),
      ],
      uses: [
        use(
          EN("Create formal emphasis", "Tạo nhấn mạnh trang trọng"),
          EN(
            "The marked word order foregrounds limitation, rarity or negative scope and is common in formal writing, speeches and literary style.",
            "Trật tự đánh dấu đưa sự hạn chế, hiếm gặp hoặc phạm vi phủ định lên nổi bật và phổ biến trong văn viết trang trọng, diễn văn, văn chương.",
          ),
          "Under no circumstances should you share the key.",
        ),
      ],
      comparisons: [
        compare(
          EN("Neutral vs inverted", "Trung tính và đảo ngữ"),
          {
            label: "neutral",
            example: "I had never seen that before.",
            meaning: EN("Ordinary information order.", "Trật tự thông tin thông thường."),
          },
          {
            label: "inverted",
            example: "Never had I seen that before.",
            meaning: EN("Stronger, formal/dramatic emphasis.", "Nhấn mạnh mạnh, trang trọng/kịch tính hơn."),
          },
          EN(
            "Use inversion because you intentionally fronted a negative/restrictive expression, not simply because the sentence contains a negative word somewhere.",
            "Dùng đảo ngữ vì bạn cố ý đưa biểu thức phủ định/hạn chế lên đầu, không chỉ vì câu có từ phủ định ở đâu đó.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "Never I have seen this.",
          "Never have I seen this.",
          EN(
            "Fronted negative expressions trigger auxiliary–subject inversion.",
            "Biểu thức phủ định đưa lên đầu kích hoạt đảo trợ động từ–chủ ngữ.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN("Invert: ‘We rarely encounter this bug.’", "Đảo ngữ: ‘We rarely encounter this bug.’"),
        "Rarely do we encounter this bug.",
        EN(
          "Present simple needs do-support after fronted rarely.",
          "Hiện tại đơn cần do-support sau rarely được đưa lên đầu.",
        ),
      ),
    },
  ),

  "other-inversion": lesson(
    EN(
      "Inversion also appears in selected formal, literary and presentational structures—after so/such, with place expressions, and in conditionals without if.",
      "Đảo ngữ còn xuất hiện trong một số cấu trúc trang trọng, văn chương và trình bày—sau so/such, với cụm nơi chốn và trong câu điều kiện lược if.",
    ),
    {
      aliases: ["so adjective inversion", "here comes", "should you need", "other inversion"],
      forms: [
        form(
          EN("So + adjective", "So + tính từ"),
          "So + adjective + be + S + that...",
          "So severe was the outage that trading stopped.",
        ),
        form(
          EN("Place/presentation", "Nơi chốn/trình bày"),
          "place expression + V + noun subject",
          "On the hill stood an old tower.",
        ),
        form(EN("Conditional", "Điều kiện"), "Had/Were/Should + S ...", "Should you need help, call me."),
      ],
      uses: [
        use(
          EN("Recognize marked register", "Nhận diện register đánh dấu"),
          EN(
            "These patterns are not neutral everyday word order; they create formal compression, dramatic presentation or literary focus.",
            "Các mẫu này không phải trật tự trung tính hằng ngày; chúng tạo sự cô đọng trang trọng, trình bày kịch tính hoặc trọng tâm văn chương.",
          ),
          "Here comes the bus.",
        ),
      ],
      comparisons: [
        compare(
          EN("Presentational inversion vs question inversion", "Đảo ngữ trình bày và đảo ngữ câu hỏi"),
          {
            label: "presentational",
            example: "On the wall hung a painting.",
            meaning: EN(
              "Verb precedes a noun subject for scene-setting.",
              "Động từ đứng trước chủ ngữ danh từ để dựng cảnh.",
            ),
          },
          {
            label: "question",
            example: "Did a painting hang there?",
            meaning: EN("Auxiliary inversion marks a question.", "Đảo trợ động từ đánh dấu câu hỏi."),
          },
          EN(
            "Not all inversion uses the same mechanism; identify the construction and register.",
            "Không phải mọi đảo ngữ dùng cùng cơ chế; cần xác định cấu trúc và register.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "So difficult the task was that we stopped.",
          "So difficult was the task that we stopped.",
          EN(
            "Formal so + adjective fronting requires inversion with be/auxiliary.",
            "Cấu trúc trang trọng đưa so + adjective lên đầu cần đảo be/trợ động từ.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Rewrite formally without if: ‘If you should need assistance, contact support.’",
          "Viết trang trọng không dùng if: ‘If you should need assistance, contact support.’",
        ),
        "Should you need assistance, contact support.",
        EN(
          "Conditional inversion moves should before the subject and removes if.",
          "Đảo ngữ điều kiện đưa should lên trước chủ ngữ và bỏ if.",
        ),
      ),
    },
  ),

  "cleft-sentences": lesson(
    EN(
      "Cleft sentences split one proposition into two clauses so the speaker can place strong focus on a chosen person, thing, time, reason or action.",
      "Cleft sentence tách một mệnh đề thành hai để người nói đặt trọng tâm mạnh vào người, vật, thời gian, lý do hoặc hành động được chọn.",
    ),
    {
      aliases: ["cleft sentence", "it was who", "what I need is", "it cleft wh cleft"],
      forms: [
        form(EN("It-cleft", "It-cleft"), "It + be + focus + relative clause", "It was Maya who found the bug."),
        form(EN("Wh-cleft", "Wh-cleft"), "What-clause + be + focus", "What we need is more time."),
        form(EN("All-cleft", "All-cleft"), "All + clause + be + focus", "All I want is a clear answer."),
      ],
      uses: [
        use(
          EN("Correct or contrast information", "Sửa hoặc đối lập thông tin"),
          EN(
            "Clefts are especially useful when the speaker contrasts one focused element with alternatives already active in the conversation.",
            "Cleft đặc biệt hữu ích khi người nói đối lập một thành phần trọng tâm với các lựa chọn khác đã có trong hội thoại.",
          ),
          "It was Tuesday, not Monday, that the system failed.",
        ),
      ],
      comparisons: [
        compare(
          EN("Neutral vs cleft", "Trung tính và cleft"),
          {
            label: "neutral",
            example: "Maya found the bug.",
            meaning: EN(
              "Broad statement; focus depends on context/intonation.",
              "Phát biểu rộng; trọng tâm phụ thuộc ngữ cảnh/ngữ điệu.",
            ),
          },
          {
            label: "cleft",
            example: "It was Maya who found the bug.",
            meaning: EN("Explicitly focuses Maya.", "Nhấn mạnh Maya một cách tường minh."),
          },
          EN(
            "Use a cleft when the focus contrast matters enough to justify the heavier structure.",
            "Dùng cleft khi đối lập trọng tâm đủ quan trọng để biện minh cho cấu trúc nặng hơn.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "It was Maya which found the bug.",
          "It was Maya who found the bug.",
          EN("Use who for a person in this relative clause.", "Dùng who cho người trong mệnh đề quan hệ này."),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Focus ‘more time’: rewrite ‘We need more time.’ as a wh-cleft.",
          "Nhấn mạnh ‘more time’: viết ‘We need more time.’ thành wh-cleft.",
        ),
        "What we need is more time.",
        EN(
          "The what-clause packages the background, leaving more time as the focus.",
          "Mệnh đề what gói phần nền, để more time thành trọng tâm.",
        ),
      ),
    },
  ),

  "emphatic-do": lesson(
    EN(
      "Do/does/did can appear in an affirmative clause to add contrastive emphasis, correction or insistence; the main verb then stays in V1.",
      "Do/does/did có thể xuất hiện trong câu khẳng định để tạo nhấn mạnh đối lập, đính chính hoặc khẳng định mạnh; động từ chính sau đó giữ V1.",
    ),
    {
      aliases: ["emphatic do", "do like", "did see", "affirmative do"],
      forms: [
        form(EN("Present", "Hiện tại"), "S + do/does + V1", "I do understand your concern."),
        form(EN("Past", "Quá khứ"), "S + did + V1", "She did send the email."),
        form(EN("Polite imperative", "Mệnh lệnh lịch sự"), "Do + V1", "Do come in."),
      ],
      uses: [
        use(
          EN("Correct a mistaken assumption", "Đính chính giả định sai"),
          EN(
            "Emphatic do often means ‘contrary to what you think/said’ or reinforces sincerity.",
            "Emphatic do thường mang nghĩa ‘trái với điều bạn nghĩ/nói’ hoặc tăng độ khẳng định chân thành.",
          ),
          "I do want to help, but I need more time.",
        ),
      ],
      comparisons: [
        compare(
          EN("Neutral vs emphatic", "Trung tính và nhấn mạnh"),
          {
            label: "neutral",
            example: "She likes the plan.",
            meaning: EN("Ordinary assertion.", "Khẳng định thông thường."),
          },
          {
            label: "emphatic",
            example: "She does like the plan.",
            meaning: EN("Corrects doubt or adds insistence.", "Đính chính sự nghi ngờ hoặc tăng nhấn mạnh."),
          },
          EN(
            "Use emphatic do when discourse creates a reason to stress the truth of the proposition.",
            "Dùng emphatic do khi ngữ cảnh tạo lý do để nhấn mạnh tính đúng của mệnh đề.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "She does likes the plan.",
          "She does like the plan.",
          EN(
            "Does carries tense/agreement, so the main verb uses V1.",
            "Does mang thì/hòa hợp nên động từ chính dùng V1.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN("Add emphatic do: ‘I understand the risk.’", "Thêm emphatic do: ‘I understand the risk.’"),
        "I do understand the risk.",
        EN(
          "Present simple emphasis uses do + V1 with subject I.",
          "Nhấn mạnh hiện tại đơn với chủ ngữ I dùng do + V1.",
        ),
      ),
    },
  ),

  fronting: lesson(
    EN(
      "Fronting moves a constituent to clause-initial position to establish topic, contrast, scene or rhetorical emphasis; it is marked relative to neutral English order.",
      "Fronting đưa một thành phần lên đầu mệnh đề để thiết lập chủ đề, đối lập, bối cảnh hoặc nhấn mạnh tu từ; đây là trật tự đánh dấu so với tiếng Anh trung tính.",
    ),
    {
      aliases: ["fronting", "topic fronting", "this book I love", "adverbial fronting"],
      forms: [
        form(
          EN("Object/topic", "Tân ngữ/chủ đề"),
          "fronted constituent + S + V",
          "This part I understand; the rest I don't.",
        ),
        form(EN("Adverbial", "Trạng ngữ"), "adverbial + clause", "At the end of the corridor, we found a door."),
        form(EN("Complement", "Bổ ngữ"), "complement + be + S", "More important is the long-term effect."),
      ],
      uses: [
        use(
          EN("Connect to discourse", "Kết nối với diễn ngôn"),
          EN(
            "Fronting often takes something already active or contrastive and makes it the frame for what follows.",
            "Fronting thường lấy một thông tin đã được kích hoạt hoặc mang tính đối lập làm khung cho phần theo sau.",
          ),
          "The design is good. The performance, however, I still worry about.",
        ),
      ],
      comparisons: [
        compare(
          EN("Neutral vs fronted", "Trung tính và fronting"),
          {
            label: "neutral",
            example: "I don't understand this part.",
            meaning: EN("Unmarked information order.", "Trật tự thông tin không đánh dấu."),
          },
          {
            label: "fronted",
            example: "This part I don't understand.",
            meaning: EN("Makes this part the contrastive topic.", "Biến this part thành chủ đề đối lập."),
          },
          EN(
            "Front only when the discourse benefits from an explicit topic/contrast; excessive fronting sounds literary or unnatural.",
            "Chỉ front khi diễn ngôn hưởng lợi từ chủ đề/đối lập rõ; lạm dụng sẽ nghe văn chương hoặc thiếu tự nhiên.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "This book do I like. (ordinary topic fronting)",
          "This book I like.",
          EN(
            "Simple object fronting does not normally trigger question-style inversion.",
            "Fronting tân ngữ đơn giản thường không kích hoạt đảo ngữ kiểu câu hỏi.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Front the contrastive object in ‘I can solve this problem, but I can't solve that one.’",
          "Đưa tân ngữ đối lập lên đầu trong ‘I can solve this problem, but I can't solve that one.’",
        ),
        "This problem I can solve, but that one I can't.",
        EN(
          "The objects become contrastive topics while subject–verb order remains.",
          "Các tân ngữ trở thành chủ đề đối lập trong khi trật tự chủ ngữ–động từ giữ nguyên.",
        ),
      ),
    },
  ),

  ellipsis: lesson(
    EN(
      "Ellipsis omits material that grammar and context make recoverable, reducing repetition while preserving the intended structure.",
      "Ellipsis lược bỏ phần mà ngữ pháp và ngữ cảnh cho phép khôi phục, giảm lặp mà vẫn giữ cấu trúc/nghĩa dự định.",
    ),
    {
      aliases: ["ellipsis", "so can I", "want to", "omitted words"],
      forms: [
        form(EN("Auxiliary ellipsis", "Lược sau trợ động từ"), "auxiliary + Ø", "I can help, and Maya can too."),
        form(EN("Infinitival ellipsis", "Lược sau to"), "to + Ø", "I didn't want to leave, but I had to."),
        form(
          EN("Comparative/coordination", "So sánh/phối hợp"),
          "parallel structure + Ø",
          "Lee ordered tea and Maya coffee.",
        ),
      ],
      uses: [
        use(
          EN("Omit only what is recoverable", "Chỉ lược phần có thể khôi phục"),
          EN(
            "Good ellipsis relies on a clear parallel antecedent; if the missing material could be interpreted in multiple ways, repeat it.",
            "Ellipsis tốt cần tiền ngữ song song rõ; nếu phần bị lược có thể hiểu nhiều cách, hãy lặp lại.",
          ),
          "She said she would call, and she did.",
        ),
      ],
      comparisons: [
        compare(
          EN("Ellipsis vs fragment", "Ellipsis và câu thiếu"),
          {
            label: "licensed ellipsis",
            example: "Can you help? — I can.",
            meaning: EN(
              "The omitted help is grammatically recoverable after can.",
              "Phần help bị lược có thể khôi phục về ngữ pháp sau can.",
            ),
          },
          {
            label: "fragment",
            example: "Because the deadline.",
            meaning: EN(
              "No clear grammatical structure licenses the omission.",
              "Không có cấu trúc ngữ pháp rõ cho phép lược bỏ.",
            ),
          },
          EN(
            "Ellipsis is rule-governed and context-supported, not simply deleting words.",
            "Ellipsis được chi phối bởi quy tắc và ngữ cảnh, không chỉ là xóa từ.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "I didn't want to go, but I had. ",
          "I didn't want to go, but I had to.",
          EN(
            "With infinitival ellipsis, to normally remains as the marker of the omitted infinitive.",
            "Với infinitival ellipsis, to thường được giữ lại để đánh dấu infinitive bị lược.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Complete naturally: ‘Maya can speak French, and Lee can ___.’",
          "Hoàn thành tự nhiên: ‘Maya can speak French, and Lee can ___.’",
        ),
        "Ø (Lee can too.)",
        EN(
          "The verb phrase speak French is recoverable after the auxiliary can.",
          "Cụm động từ speak French có thể khôi phục sau trợ động từ can.",
        ),
      ),
    },
  ),

  substitution: lesson(
    EN(
      "Substitution replaces repeated linguistic material with a pro-form such as one/ones, do so, so/not or an auxiliary, preserving reference without repeating the full phrase.",
      "Substitution thay phần ngôn ngữ lặp bằng pro-form như one/ones, do so, so/not hoặc trợ động từ, giữ tham chiếu mà không lặp cả cụm.",
    ),
    {
      aliases: ["substitution grammar", "do so", "I think so", "one ones", "so not"],
      forms: [
        form(EN("Noun phrase", "Cụm danh từ"), "one/ones", "I prefer the smaller one."),
        form(EN("Verb phrase", "Cụm động từ"), "do so / auxiliary", "They promised to respond and did so."),
        form(EN("Clause/proposition", "Mệnh đề/phát biểu"), "so / not", "Will it work? I think so."),
      ],
      uses: [
        use(
          EN("Choose a pro-form matching the unit", "Chọn pro-form phù hợp đơn vị được thay"),
          EN(
            "Different substitutes replace different grammatical sizes: noun phrase, verb phrase or proposition.",
            "Các dạng thay thế khác nhau thay các đơn vị ngữ pháp khác nhau: cụm danh từ, cụm động từ hoặc cả phát biểu.",
          ),
          "Is demand falling? It seems so.",
        ),
      ],
      comparisons: [
        compare(
          EN("Ellipsis vs substitution", "Ellipsis và substitution"),
          {
            label: "ellipsis",
            example: "I can help and Maya can too.",
            meaning: EN("Material is omitted after the auxiliary.", "Phần ngôn ngữ bị lược sau trợ động từ."),
          },
          {
            label: "substitution",
            example: "I promised to help and did so.",
            meaning: EN("Do so overtly replaces the verb phrase.", "Do so hiển thị rõ để thay cụm động từ."),
          },
          EN(
            "Ellipsis leaves a gap; substitution inserts another form that stands for the repeated unit.",
            "Ellipsis để lại chỗ trống; substitution chèn một dạng khác đại diện cho phần lặp.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "I need a charger. Do you have it? (intended: any charger of that type)",
          "I need a charger. Do you have one?",
          EN(
            "It refers to the same specific charger; one means another member of the same category.",
            "It chỉ đúng chiếc sạc cụ thể; one nghĩa là một chiếc khác cùng loại.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Complete: ‘Do you think prices will fall?’ — ‘I think ___.’",
          "Hoàn thành: ‘Do you think prices will fall?’ — ‘I think ___.’",
        ),
        "so",
        EN("So substitutes for the proposition prices will fall.", "So thay cho toàn phát biểu prices will fall."),
      ),
    },
  ),

  subjunctive: lesson(
    EN(
      "The mandative subjunctive uses the base verb after demands, recommendations and necessity expressions, especially in formal American/international English.",
      "Mandative subjunctive dùng động từ nguyên mẫu sau yêu cầu, đề xuất và biểu thức cần thiết, đặc biệt trong tiếng Anh Mỹ/quốc tế trang trọng.",
    ),
    {
      aliases: ["subjunctive", "suggest that he be", "recommend that", "mandative"],
      forms: [
        form(
          EN("Mandative that-clause", "Mệnh đề that mang tính yêu cầu"),
          "verb/adjective + that + S + V1",
          "They recommended that she apply immediately.",
        ),
        form(EN("Be", "Be"), "that + S + be", "It is essential that he be informed."),
        form(
          EN("British alternative", "Biến thể Anh"),
          "that + S + should + V1",
          "They recommended that she should apply.",
        ),
      ],
      uses: [
        use(
          EN(
            "Express desired/required action, not factual tense",
            "Diễn tả hành động được yêu cầu/mong muốn, không phải thì sự thật",
          ),
          EN(
            "The base form signals that the clause is mandated or proposed rather than asserted as a fact.",
            "Dạng nguyên mẫu báo mệnh đề là điều được yêu cầu/đề xuất chứ không khẳng định như sự thật.",
          ),
          "The committee insisted that the report be revised.",
        ),
      ],
      comparisons: [
        compare(
          EN("Subjunctive vs ordinary indicative", "Subjunctive và indicative thông thường"),
          {
            label: "subjunctive",
            example: "I insist that he leave now.",
            meaning: EN("Desired/required action.", "Hành động được yêu cầu."),
          },
          {
            label: "indicative",
            example: "I know that he leaves at six.",
            meaning: EN("Factual assertion about schedule/habit.", "Khẳng định sự thật về lịch/thói quen."),
          },
          EN(
            "The trigger meaning—demand, recommendation, necessity—licenses the subjunctive base form.",
            "Nghĩa kích hoạt—yêu cầu, đề xuất, cần thiết—cho phép dạng subjunctive nguyên mẫu.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "They suggested that he goes home.",
          "They suggested that he go home.",
          EN(
            "Formal mandative subjunctive uses the base form go, not third-person goes.",
            "Mandative subjunctive trang trọng dùng dạng nguyên mẫu go, không dùng goes ngôi ba.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Complete formally: ‘It is vital that every member ___ present.’ (be)",
          "Hoàn thành trang trọng: ‘It is vital that every member ___ present.’ (be)",
        ),
        "be",
        EN(
          "Vital triggers a mandative subjunctive base form.",
          "Vital kích hoạt mandative subjunctive dạng nguyên mẫu.",
        ),
      ),
    },
  ),

  nominalisation: lesson(
    EN(
      "Nominalisation turns an action or quality into a noun phrase, allowing denser packaging and impersonal framing—but too much can hide agents and make prose heavy.",
      "Nominalisation biến hành động hoặc phẩm chất thành cụm danh từ, giúp đóng gói thông tin dày và phi cá nhân hơn—nhưng lạm dụng có thể che chủ thể và làm văn nặng.",
    ),
    {
      aliases: ["nominalisation", "nominalization", "decide decision", "formal writing nouns"],
      forms: [
        form(EN("Verb → noun", "Động từ → danh từ"), "verb → nominal form", "decide → decision · analyse → analysis"),
        form(EN("Adjective → noun", "Tính từ → danh từ"), "adjective → nominal form", "possible → possibility"),
        form(EN("Clause packaging", "Đóng gói mệnh đề"), "the + noun + of/by...", "the rapid expansion of the network"),
      ],
      uses: [
        use(
          EN("Package concepts for formal argument", "Đóng gói khái niệm cho lập luận trang trọng"),
          EN(
            "Nominalisation makes processes easier to refer back to, classify and connect as abstract concepts.",
            "Nominalisation giúp quá trình dễ được nhắc lại, phân loại và kết nối như khái niệm trừu tượng.",
          ),
          "The committee rejected the plan. This rejection caused delays.",
        ),
      ],
      comparisons: [
        compare(
          EN("Verb style vs nominal style", "Văn phong động từ và danh từ hóa"),
          {
            label: "verb",
            example: "The team analysed the data carefully.",
            meaning: EN("Clear agent and action; often more direct.", "Chủ thể/hành động rõ; thường trực tiếp hơn."),
          },
          {
            label: "nominal",
            example: "Careful analysis of the data was conducted by the team.",
            meaning: EN("Denser and more formal, but heavier.", "Dày và trang trọng hơn nhưng nặng hơn."),
          },
          EN(
            "Use nominalisation when the concept itself matters; prefer verbs when action and agency should stay clear.",
            "Dùng nominalisation khi bản thân khái niệm quan trọng; ưu tiên động từ khi cần làm rõ hành động và chủ thể.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "The implementation of the improvement of the process resulted in the reduction of errors.",
          "Improving the process reduced errors.",
          EN(
            "Stacked nominalisations can bury the action and make a simple relationship hard to read.",
            "Nhiều nominalisation chồng nhau có thể che hành động và làm quan hệ đơn giản khó đọc.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Nominalise ‘The company expanded rapidly’ for later reference.",
          "Danh từ hóa ‘The company expanded rapidly’ để nhắc lại sau đó.",
        ),
        "the company's rapid expansion",
        EN(
          "Expansion packages the action expand as a noun phrase.",
          "Expansion đóng gói hành động expand thành cụm danh từ.",
        ),
      ),
    },
  ),

  "hedging-stance": lesson(
    EN(
      "Hedging calibrates certainty, commitment and interpersonal force; strong academic/professional writing often distinguishes evidence from absolute fact rather than sounding maximally certain.",
      "Hedging điều chỉnh mức độ chắc chắn, cam kết và sắc thái liên cá nhân; văn học thuật/chuyên nghiệp tốt thường phân biệt bằng chứng với sự thật tuyệt đối thay vì luôn nói chắc chắn tối đa.",
    ),
    {
      aliases: ["hedging", "stance", "may might appear suggest likely", "academic caution"],
      forms: [
        form(EN("Modal", "Modal"), "may/might/could + V1", "The change may affect demand."),
        form(
          EN("Adverb/adjective", "Trạng từ/tính từ"),
          "probably/possibly/likely/apparent",
          "It is likely that costs will rise.",
        ),
        form(
          EN("Reporting frame", "Khung tường thuật"),
          "evidence/data + suggest/appear to",
          "The data suggest that demand is weakening.",
        ),
      ],
      uses: [
        use(
          EN("Match claim strength to evidence", "Khớp độ mạnh của khẳng định với bằng chứng"),
          EN(
            "Hedges are not weakness when evidence is uncertain; they make the writer's epistemic position more precise.",
            "Hedge không phải yếu đuối khi bằng chứng chưa chắc; chúng làm vị thế nhận thức của người viết chính xác hơn.",
          ),
          "These results appear to support the hypothesis.",
        ),
      ],
      comparisons: [
        compare(
          EN("Absolute vs calibrated", "Tuyệt đối và có điều chỉnh"),
          {
            label: "absolute",
            example: "This policy will cause unemployment.",
            meaning: EN("Very strong certainty/causal claim.", "Khẳng định nhân quả/chắc chắn rất mạnh."),
          },
          {
            label: "hedged",
            example: "This policy may contribute to higher unemployment.",
            meaning: EN("Calibrates possibility and causal strength.", "Điều chỉnh mức khả năng và độ mạnh nhân quả."),
          },
          EN(
            "Choose claim strength that your evidence can support; do not hedge mechanically every sentence.",
            "Chọn độ mạnh khẳng định mà bằng chứng hỗ trợ được; không hedge máy móc mọi câu.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "The data definitely prove that the policy always fails. (limited observational evidence)",
          "The data suggest that the policy may be less effective in these conditions.",
          EN(
            "Overclaiming certainty can misrepresent limited evidence; use calibrated stance where appropriate.",
            "Khẳng định quá chắc có thể bóp méo bằng chứng hạn chế; dùng stance phù hợp khi cần.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Make more cautious: ‘This feature causes users to leave.’",
          "Làm thận trọng hơn: ‘This feature causes users to leave.’",
        ),
        "This feature may contribute to users leaving.",
        EN(
          "May + contribute to reduces certainty and causal force.",
          "May + contribute to giảm độ chắc chắn và mức độ khẳng định nhân quả.",
        ),
      ),
    },
  ),

  "complex-embedding": lesson(
    EN(
      "Complex embedding nests clauses and modifiers inside larger structures; good control depends on keeping each clause boundary, head noun and reference relationship visible.",
      "Complex embedding lồng mệnh đề và bổ nghĩa vào cấu trúc lớn hơn; kiểm soát tốt phụ thuộc vào việc giữ ranh giới mệnh đề, danh từ trung tâm và quan hệ tham chiếu rõ ràng.",
    ),
    {
      aliases: ["complex embedding", "embedded clauses", "nested relative clause", "multiple subordination"],
      forms: [
        form(
          EN("Clause inside clause", "Mệnh đề trong mệnh đề"),
          "main + [noun clause containing another clause]",
          "We believe [that the plan [which Maya proposed] will work].",
        ),
        form(
          EN("Noun phrase embedding", "Lồng trong cụm danh từ"),
          "head noun + complement/relative + embedded material",
          "the claim that prices will fall after demand slows",
        ),
      ],
      uses: [
        use(
          EN("Layer information without losing the reader", "Xếp lớp thông tin mà không làm mất người đọc"),
          EN(
            "Embedding is useful for precise relationships, but long center-embedded chains increase processing difficulty quickly.",
            "Embedding hữu ích cho quan hệ chính xác, nhưng chuỗi lồng giữa câu dài làm độ khó xử lý tăng nhanh.",
          ),
          "The report that the team said the client requested was delayed. (grammatical but heavy)",
        ),
      ],
      comparisons: [
        compare(
          EN("Deep embedding vs sentence split", "Lồng sâu và tách câu"),
          {
            label: "embedded",
            example: "The proposal that the team that we hired created was rejected.",
            meaning: EN("Compact but difficult to parse.", "Cô đọng nhưng khó phân tích."),
          },
          {
            label: "split",
            example: "We hired a team to create the proposal. The proposal was rejected.",
            meaning: EN("Clearer processing, less syntactic density.", "Dễ xử lý hơn, mật độ cú pháp thấp hơn."),
          },
          EN(
            "Use embedding for genuine structural relationships, not merely to maximize information per sentence.",
            "Dùng embedding cho quan hệ cấu trúc thật sự, không chỉ để nhồi tối đa thông tin vào một câu.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "The report which the team that we hired after the merger because demand grew wrote was delayed.",
          "The team we hired after the merger wrote the report. Because demand had grown, the report was delayed.",
          EN(
            "Too many nested modifiers obscure heads and clause boundaries; splitting can restore clarity.",
            "Quá nhiều bổ nghĩa lồng nhau che hạt nhân và ranh giới mệnh đề; tách câu giúp khôi phục độ rõ.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Identify the main clause in: ‘We know that the policy which they announced will change.’",
          "Xác định mệnh đề chính trong: ‘We know that the policy which they announced will change.’",
        ),
        "We know ...",
        EN(
          "The that-clause is the object of know, and the which-clause is embedded inside that object clause.",
          "Mệnh đề that là tân ngữ của know, còn mệnh đề which được lồng bên trong mệnh đề tân ngữ đó.",
        ),
      ),
    },
  ),

  "marked-information-structure": lesson(
    EN(
      "Marked information structure deliberately departs from neutral word order to control topic, focus, contrast and the flow from given to new information.",
      "Cấu trúc thông tin đánh dấu cố ý lệch khỏi trật tự trung tính để kiểm soát chủ đề, trọng tâm, đối lập và dòng thông tin từ đã biết tới mới.",
    ),
    {
      aliases: [
        "marked information structure",
        "topic focus",
        "left dislocation",
        "right dislocation",
        "focus structure",
      ],
      forms: [
        form(EN("Fronting", "Fronting"), "focused/topic element + clause", "This one I really like."),
        form(
          EN("Left dislocation", "Left dislocation"),
          "topic, pronoun + clause",
          "That new manager, I don't trust him yet.",
        ),
        form(
          EN("Right dislocation", "Right dislocation"),
          "pronoun + clause, noun phrase",
          "She's very capable, your new lead.",
        ),
      ],
      uses: [
        use(
          EN("Manage discourse, not basic grammar", "Quản lý diễn ngôn, không phải ngữ pháp nền"),
          EN(
            "Marked structures help speakers establish or re-activate a topic, correct contrast, or place a focus where neutral word order would not.",
            "Cấu trúc đánh dấu giúp người nói thiết lập/kích hoạt lại chủ đề, sửa đối lập hoặc đặt trọng tâm ở vị trí mà trật tự trung tính không thể hiện rõ.",
          ),
          "The budget, we can fix. The deadline is the real problem.",
        ),
      ],
      comparisons: [
        compare(
          EN("Neutral vs marked", "Trung tính và đánh dấu"),
          {
            label: "neutral",
            example: "I really like this one.",
            meaning: EN("Unmarked subject–verb–object flow.", "Dòng chủ ngữ–động từ–tân ngữ không đánh dấu."),
          },
          {
            label: "marked",
            example: "This one, I really like.",
            meaning: EN(
              "Makes this one the discourse topic/contrast.",
              "Biến this one thành chủ đề/đối lập trong diễn ngôn.",
            ),
          },
          EN(
            "Marked order should serve a real information-structure purpose; otherwise it can sound theatrical, literary or non-native.",
            "Trật tự đánh dấu cần phục vụ mục đích cấu trúc thông tin thật; nếu không có thể nghe kịch tính, văn chương hoặc thiếu tự nhiên.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "Yesterday went I to the office. (attempted emphasis)",
          "Yesterday, I went to the office.",
          EN(
            "Fronting an adverbial does not normally invert subject and lexical verb in neutral modern English.",
            "Đưa trạng ngữ lên đầu thường không đảo chủ ngữ và động từ từ vựng trong tiếng Anh hiện đại trung tính.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Front the contrastive topic ‘the cost’ in ‘I can accept the delay, but I can't accept the cost.’",
          "Đưa chủ đề đối lập ‘the cost’ lên đầu trong ‘I can accept the delay, but I can't accept the cost.’",
        ),
        "The delay I can accept, but the cost I can't.",
        EN(
          "Fronting creates explicit contrast while preserving subject–auxiliary order inside each clause.",
          "Fronting tạo đối lập rõ trong khi giữ trật tự chủ ngữ–trợ động từ bên trong từng mệnh đề.",
        ),
      ),
    },
  ),
};

export const ADVANCED_GRAMMAR_LESSONS: GrammarLessonMap = Object.freeze({
  ...AGREEMENT_INFORMATION_LESSONS,
  ...ADVANCED_LESSONS,
});
