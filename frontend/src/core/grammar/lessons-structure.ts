import { compare, form, lesson, mistake, quickCheck, text, use } from "./lesson-builders";
import type { GrammarLessonMap } from "./types";

const EN = text;

const ADJECTIVE_ADVERB_LESSONS: GrammarLessonMap = {
  "adjective-position": lesson(
    EN(
      "Adjectives mainly appear before a noun or after a linking verb; some adjectives strongly prefer only one of those positions.",
      "Tính từ chủ yếu đứng trước danh từ hoặc sau động từ nối; một số tính từ chỉ tự nhiên ở một trong hai vị trí.",
    ),
    {
      aliases: ["adjective position", "attributive predicative", "afraid asleep"],
      forms: [
        form(EN("Before noun", "Trước danh từ"), "adjective + noun", "a difficult decision"),
        form(
          EN("After linking verb", "Sau động từ nối"),
          "be/seem/become/look + adjective",
          "The decision seems difficult.",
        ),
      ],
      uses: [
        use(
          EN(
            "Check whether the adjective describes a noun directly or the subject after a linking verb",
            "Xác định tính từ bổ nghĩa trực tiếp cho danh từ hay mô tả chủ ngữ sau động từ nối",
          ),
          EN(
            "Most common adjectives allow both positions, but a small group such as afraid/asleep is normally predicative.",
            "Phần lớn tính từ phổ biến dùng được cả hai vị trí, nhưng một số như afraid/asleep thường chỉ dùng sau động từ nối.",
          ),
          "The child is asleep. / a sleeping child",
        ),
      ],
      comparisons: [
        compare(
          EN("Attributive vs predicative", "Vị trí trước danh từ và sau động từ nối"),
          {
            label: "Attributive",
            example: "a responsible manager",
            meaning: EN("Directly modifies the noun.", "Bổ nghĩa trực tiếp cho danh từ."),
          },
          {
            label: "Predicative",
            example: "The manager is responsible.",
            meaning: EN("Completes a linking-verb clause.", "Hoàn tất mệnh đề với động từ nối."),
          },
          EN(
            "Meaning is often similar, but position can affect which adjectives are possible and sometimes the interpretation.",
            "Nghĩa thường tương tự, nhưng vị trí có thể quyết định tính từ nào dùng được và đôi khi làm đổi cách hiểu.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "an asleep child",
          "a sleeping child / a child who is asleep",
          EN(
            "Asleep is normally predicative, not directly before a noun.",
            "Asleep thường chỉ dùng sau động từ nối, không đứng trực tiếp trước danh từ.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Choose the natural form: ‘an afraid child’ or ‘a frightened child’",
          "Chọn dạng tự nhiên: ‘an afraid child’ hay ‘a frightened child’",
        ),
        "a frightened child",
        EN(
          "Afraid is normally predicative; frightened can be attributive.",
          "Afraid thường dùng sau động từ nối; frightened có thể đứng trước danh từ.",
        ),
      ),
    },
  ),

  "adjective-order": lesson(
    EN(
      "When several adjectives come before one noun, English has a strong default order: opinion before size/age/shape/color/origin/material/purpose.",
      "Khi nhiều tính từ cùng đứng trước một danh từ, tiếng Anh có trật tự mặc định khá mạnh: ý kiến trước kích thước/tuổi/hình dạng/màu sắc/nguồn gốc/chất liệu/mục đích.",
    ),
    {
      aliases: ["adjective order", "opinion size age color origin material", "osacomp"],
      forms: [
        form(
          EN("Common sequence", "Trật tự phổ biến"),
          "opinion → size → age → shape → color → origin → material → purpose → noun",
          "a beautiful small old Italian wooden table",
        ),
        form(
          EN("Coordinate adjectives", "Tính từ đồng cấp"),
          "adjective, adjective + noun",
          "a long, difficult meeting",
        ),
      ],
      uses: [
        use(
          EN(
            "Use the order as a default, not a rigid mathematical law",
            "Dùng trật tự này như mặc định, không phải công thức tuyệt đối",
          ),
          EN(
            "Speakers rarely stack every category; the hierarchy mainly explains why some sequences sound natural and others do not.",
            "Người nói hiếm khi xếp đủ mọi nhóm; thứ tự chủ yếu giải thích vì sao một số chuỗi nghe tự nhiên còn chuỗi khác thì không.",
          ),
          "a lovely old stone house",
        ),
      ],
      comparisons: [
        compare(
          EN("Opinion vs factual property", "Ý kiến và thuộc tính thực tế"),
          {
            label: "Opinion first",
            example: "a beautiful red car",
            meaning: EN(
              "Evaluation usually precedes descriptive properties.",
              "Đánh giá thường đứng trước thuộc tính mô tả.",
            ),
          },
          {
            label: "Marked order",
            example: "a red beautiful car",
            meaning: EN("Sounds unnatural in neutral English.", "Nghe không tự nhiên trong tiếng Anh trung tính."),
          },
          EN(
            "Put subjective evaluation earlier and noun-classifying properties closer to the noun.",
            "Đặt đánh giá chủ quan sớm hơn và thuộc tính phân loại danh từ gần danh từ hơn.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "a wooden old chair",
          "an old wooden chair",
          EN("Age normally comes before material.", "Tuổi/độ cũ thường đứng trước chất liệu."),
        ),
      ],
      quickCheck: quickCheck(
        EN("Order: Italian / beautiful / leather / bag", "Sắp xếp: Italian / beautiful / leather / bag"),
        "a beautiful Italian leather bag",
        EN(
          "Opinion precedes origin, and material stays closest to the noun.",
          "Ý kiến đứng trước nguồn gốc, chất liệu đứng gần danh từ hơn.",
        ),
      ),
    },
  ),

  "ed-ing-adjectives": lesson(
    EN(
      "-ing adjectives describe the source/cause of a feeling; -ed adjectives describe the person or thing experiencing that feeling.",
      "Tính từ -ing mô tả nguồn gây cảm xúc; tính từ -ed mô tả người/vật trải nghiệm cảm xúc đó.",
    ),
    {
      aliases: ["ed ing adjectives", "bored boring", "interested interesting"],
      forms: [
        form(EN("Cause", "Nguyên nhân"), "V-ing adjective", "The lecture was boring."),
        form(EN("Experience", "Người/vật trải nghiệm"), "V-ed adjective", "The students were bored."),
      ],
      uses: [
        use(
          EN("Ask ‘causes the feeling’ or ‘has the feeling’", "Hỏi ‘gây cảm xúc’ hay ‘có cảm xúc’"),
          EN(
            "This semantic decision is more reliable than memorizing isolated pairs.",
            "Quyết định theo nghĩa này đáng tin cậy hơn việc học thuộc từng cặp rời rạc.",
          ),
          "The news was surprising. I was surprised.",
        ),
      ],
      comparisons: [
        compare(
          EN("Boring vs bored", "Boring và bored"),
          {
            label: "boring",
            example: "The movie is boring.",
            meaning: EN("It causes boredom.", "Nó gây cảm giác chán."),
          },
          { label: "bored", example: "I'm bored.", meaning: EN("I experience boredom.", "Tôi cảm thấy chán.") },
          EN(
            "-ing usually points outward to the stimulus; -ed points inward to the experiencer.",
            "-ing thường chỉ tác nhân gây cảm xúc; -ed chỉ người/vật trải nghiệm cảm xúc.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "I'm boring in this class. (intended: I feel bored)",
          "I'm bored in this class.",
          EN("Use -ed for the person experiencing the feeling.", "Dùng -ed cho người đang trải nghiệm cảm xúc."),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Choose: ‘The instructions were very ___, so everyone felt ___.’ (confusing/confused)",
          "Chọn: ‘The instructions were very ___, so everyone felt ___.’ (confusing/confused)",
        ),
        "confusing, confused",
        EN(
          "Instructions cause the state; people experience it.",
          "Hướng dẫn gây ra trạng thái; con người trải nghiệm trạng thái đó.",
        ),
      ),
    },
  ),

  "adverb-types": lesson(
    EN(
      "Adverbs answer different questions—how, how often, when, where, to what degree, or from whose viewpoint—and their type affects placement.",
      "Trạng từ trả lời các câu hỏi khác nhau—như thế nào, thường xuyên ra sao, khi nào, ở đâu, mức độ nào, hay từ góc nhìn nào—và loại trạng từ ảnh hưởng vị trí.",
    ),
    {
      aliases: ["adverb types", "manner frequency time place degree viewpoint"],
      forms: [
        form(EN("Manner", "Cách thức"), "V + manner adverb", "She spoke clearly."),
        form(EN("Frequency", "Tần suất"), "frequency adverb + main V", "We often meet online."),
        form(EN("Degree", "Mức độ"), "degree adverb + adjective/adverb", "extremely useful"),
      ],
      uses: [
        use(
          EN("Identify function before position", "Xác định chức năng trước vị trí"),
          EN(
            "The same-looking adverb can behave differently depending on whether it modifies a verb, adjective, whole clause or speaker stance.",
            "Một trạng từ có thể cư xử khác nhau tùy nó bổ nghĩa cho động từ, tính từ, toàn mệnh đề hay thái độ người nói.",
          ),
          "Fortunately, nobody was hurt. / She answered carefully.",
        ),
      ],
      comparisons: [
        compare(
          EN("Manner vs viewpoint", "Cách thức và góc nhìn"),
          {
            label: "Manner",
            example: "He answered honestly.",
            meaning: EN("Describes how he answered.", "Mô tả cách anh ấy trả lời."),
          },
          {
            label: "Viewpoint",
            example: "Honestly, I disagree.",
            meaning: EN(
              "Signals the speaker's stance toward the whole statement.",
              "Biểu thị thái độ người nói với toàn phát biểu.",
            ),
          },
          EN(
            "Comma position and scope often reveal whether the adverb modifies the action or the whole clause.",
            "Dấu phẩy và phạm vi thường cho biết trạng từ bổ nghĩa cho hành động hay toàn mệnh đề.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "She speaks very fluently English.",
          "She speaks English very fluently.",
          EN(
            "Manner adverbs normally do not split a verb from its direct object.",
            "Trạng từ cách thức thường không chen giữa động từ và tân ngữ trực tiếp.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "What type is ‘probably’ in ‘She will probably come’ ?",
          "‘Probably’ thuộc loại nào trong ‘She will probably come’?",
        ),
        "degree/certainty (stance) adverb",
        EN(
          "It expresses the speaker's assessment of likelihood.",
          "Nó thể hiện đánh giá của người nói về khả năng xảy ra.",
        ),
      ),
    },
  ),

  "adverb-position": lesson(
    EN(
      "Adverb position follows scope: frequency tends to sit mid-clause, manner often after the verb/object, and time/place commonly toward the end or front for framing.",
      "Vị trí trạng từ phụ thuộc phạm vi: tần suất thường ở giữa câu, cách thức thường sau động từ/tân ngữ, còn thời gian/nơi chốn thường ở cuối hoặc đầu câu để tạo khung.",
    ),
    {
      aliases: ["adverb position", "always before verb", "after be", "manner adverb placement"],
      forms: [
        form(
          EN("Frequency with main verb", "Tần suất với động từ chính"),
          "S + frequency + main V",
          "She usually arrives early.",
        ),
        form(EN("Frequency with be", "Tần suất với be"), "S + be + frequency", "She is usually early."),
        form(EN("Manner", "Cách thức"), "V + O + manner", "He explained the issue clearly."),
      ],
      uses: [
        use(
          EN("Protect verb–object unity", "Giữ động từ và tân ngữ liền nhau"),
          EN(
            "A safe default is not to place a manner adverb between a transitive verb and its object.",
            "Mặc định an toàn là không đặt trạng từ cách thức giữa ngoại động từ và tân ngữ.",
          ),
          "She completed the task quickly.",
        ),
      ],
      comparisons: [
        compare(
          EN("Mid vs end position", "Vị trí giữa và cuối"),
          {
            label: "Frequency",
            example: "I rarely eat out.",
            meaning: EN("Mid position near the finite verb.", "Vị trí giữa gần động từ chia thì."),
          },
          {
            label: "Manner",
            example: "I answered the question carefully.",
            meaning: EN("End position after the object.", "Vị trí cuối sau tân ngữ."),
          },
          EN(
            "Different semantic types have different neutral positions; moving them can change focus or sound marked.",
            "Các loại nghĩa khác nhau có vị trí trung tính khác nhau; di chuyển có thể đổi trọng tâm hoặc tạo sắc thái đặc biệt.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "I drink always coffee.",
          "I always drink coffee.",
          EN(
            "Frequency adverbs normally go before the main lexical verb.",
            "Trạng từ tần suất thường đứng trước động từ từ vựng chính.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN("Place ‘often’: ‘She is late.’", "Đặt ‘often’ vào câu: ‘She is late.’"),
        "She is often late.",
        EN(
          "With be, frequency adverbs normally follow the verb.",
          "Với be, trạng từ tần suất thường đứng sau động từ.",
        ),
      ),
    },
  ),

  comparatives: lesson(
    EN(
      "Comparatives express a difference between two reference points; short adjectives usually take -er, longer ones usually use more.",
      "So sánh hơn diễn tả sự khác biệt giữa hai mốc; tính từ ngắn thường thêm -er, tính từ dài thường dùng more.",
    ),
    {
      aliases: ["comparative", "er than", "more than", "much better"],
      forms: [
        form(EN("Short adjective", "Tính từ ngắn"), "adjective-er + than", "This route is faster than the other one."),
        form(
          EN("Long adjective", "Tính từ dài"),
          "more + adjective + than",
          "This option is more reliable than that one.",
        ),
        form(EN("Modifier", "Từ bổ nghĩa"), "much/far/a little + comparative", "It's much easier now."),
      ],
      uses: [
        use(
          EN("Compare along one property", "So sánh theo một thuộc tính"),
          EN(
            "The than-phrase can be omitted when the comparison standard is already clear.",
            "Cụm than có thể lược khi tiêu chuẩn so sánh đã rõ.",
          ),
          "Prices are getting higher.",
        ),
      ],
      comparisons: [
        compare(
          EN("-er vs more", "-er và more"),
          {
            label: "short/common",
            example: "faster, smaller",
            meaning: EN(
              "Often one syllable; some two-syllable adjectives also use -er.",
              "Thường một âm tiết; một số tính từ hai âm tiết cũng dùng -er.",
            ),
          },
          {
            label: "long",
            example: "more efficient",
            meaning: EN("Longer adjectives normally use more.", "Tính từ dài thường dùng more."),
          },
          EN(
            "Do not combine both markers: use better or more efficient, not more better.",
            "Không kết hợp cả hai dấu hiệu: dùng better hoặc more efficient, không dùng more better.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "more easier",
          "easier",
          EN("Easier already contains the comparative marker -er.", "Easier đã có dấu hiệu so sánh -er."),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Complete: ‘This test is ___ than the last one.’ (difficult)",
          "Hoàn thành: ‘This test is ___ than the last one.’ (difficult)",
        ),
        "more difficult",
        EN("Difficult is a longer adjective, so use more.", "Difficult là tính từ dài nên dùng more."),
      ),
    },
  ),

  superlatives: lesson(
    EN(
      "Superlatives identify the highest or lowest degree within a defined comparison set; short adjectives usually take -est and longer ones use most.",
      "So sánh nhất xác định mức cao nhất/thấp nhất trong một tập so sánh xác định; tính từ ngắn thường thêm -est, tính từ dài dùng most.",
    ),
    {
      aliases: ["superlative", "est", "most adjective", "best worst"],
      forms: [
        form(EN("Short adjective", "Tính từ ngắn"), "the + adjective-est", "the fastest route"),
        form(EN("Long adjective", "Tính từ dài"), "the most + adjective", "the most reliable option"),
        form(EN("Set", "Tập so sánh"), "superlative + in/of + group", "the best result in the class"),
      ],
      uses: [
        use(
          EN("Name the comparison set when needed", "Nêu tập so sánh khi cần"),
          EN(
            "A superlative is meaningful relative to a group, place or time period, even if that set is implicit.",
            "So sánh nhất có nghĩa khi gắn với một nhóm, nơi hoặc thời kỳ, dù tập đó có thể được hiểu ngầm.",
          ),
          "This is the busiest day of the year.",
        ),
      ],
      comparisons: [
        compare(
          EN("Comparative vs superlative", "So sánh hơn và so sánh nhất"),
          {
            label: "Comparative",
            example: "A is faster than B.",
            meaning: EN("Direct difference between reference points.", "So sánh trực tiếp giữa các mốc."),
          },
          {
            label: "Superlative",
            example: "A is the fastest of the three.",
            meaning: EN("Extreme member of a set.", "Thành viên ở mức cực trị trong tập."),
          },
          EN(
            "Use comparative for relational difference; superlative for the extreme within a set.",
            "Dùng so sánh hơn cho quan hệ khác biệt; so sánh nhất cho cực trị trong một tập.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "the most fastest",
          "the fastest",
          EN("Do not combine most with an -est form.", "Không kết hợp most với dạng -est."),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Complete: ‘It was ___ presentation of the day.’ (interesting)",
          "Hoàn thành: ‘It was ___ presentation of the day.’ (interesting)",
        ),
        "the most interesting",
        EN(
          "Interesting is long, and the phrase compares within the day's set.",
          "Interesting là tính từ dài và câu so sánh trong tập các bài thuyết trình của ngày đó.",
        ),
      ),
    },
  ),

  "as-as": lesson(
    EN(
      "As ... as compares two reference points on the same scale and presents them as equal; not as/so ... as presents inequality.",
      "As ... as so sánh hai mốc trên cùng thang đo và trình bày chúng ngang nhau; not as/so ... as diễn tả không ngang bằng.",
    ),
    {
      aliases: ["as as comparison", "not as as", "twice as"],
      forms: [
        form(EN("Equality", "Ngang bằng"), "as + adjective/adverb + as", "This plan is as practical as the old one."),
        form(
          EN("Inequality", "Không ngang bằng"),
          "not as/so + adjective/adverb + as",
          "This route isn't as fast as the highway.",
        ),
        form(EN("Multiplier", "Bội số"), "twice/three times + as ... as", "The new screen is twice as bright."),
      ],
      uses: [
        use(
          EN("Compare equality rather than direction", "So sánh mức ngang bằng thay vì hướng hơn/kém"),
          EN(
            "Use this structure when the point is whether two values match on a property, not which one is greater.",
            "Dùng cấu trúc này khi trọng tâm là hai giá trị có ngang nhau trên một thuộc tính hay không, không phải cái nào lớn hơn.",
          ),
          "She works as carefully as her colleague.",
        ),
      ],
      comparisons: [
        compare(
          EN("Not as ... as vs comparative", "Not as ... as và so sánh hơn"),
          {
            label: "not as",
            example: "A isn't as expensive as B.",
            meaning: EN("Frames A as below B on the scale.", "Đặt A thấp hơn B trên thang đo."),
          },
          {
            label: "comparative",
            example: "A is cheaper than B.",
            meaning: EN("States the directional difference directly.", "Nêu trực tiếp hướng khác biệt."),
          },
          EN(
            "Both can express similar facts, but the framing differs.",
            "Cả hai có thể diễn tả cùng sự thật nhưng cách đóng khung khác nhau.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "as more useful as",
          "as useful as",
          EN(
            "Do not put a comparative form inside the basic as ... as frame.",
            "Không dùng dạng so sánh hơn bên trong khung as ... as cơ bản.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Rewrite with as ... as: ‘A and B are equally reliable.’",
          "Viết lại với as ... as: ‘A and B are equally reliable.’",
        ),
        "A is as reliable as B.",
        EN(
          "Equality on the adjective reliable uses as + adjective + as.",
          "Sự ngang bằng với tính từ reliable dùng as + adjective + as.",
        ),
      ),
    },
  ),

  "too-enough": lesson(
    EN(
      "Too means a degree beyond what is acceptable or useful; enough means the required degree or quantity is reached.",
      "Too nghĩa là mức vượt quá ngưỡng chấp nhận/hữu ích; enough nghĩa là đạt đủ mức hoặc lượng cần thiết.",
    ),
    {
      aliases: ["too enough", "too adjective to", "adjective enough", "enough noun"],
      forms: [
        form(EN("Excess", "Quá mức"), "too + adjective/adverb + (to V)", "It's too late to call."),
        form(
          EN("Sufficient quality", "Đủ mức độ"),
          "adjective/adverb + enough + (to V)",
          "She's experienced enough to lead.",
        ),
        form(EN("Sufficient quantity", "Đủ số lượng"), "enough + noun", "We have enough time."),
      ],
      uses: [
        use(
          EN("Think threshold", "Hãy nghĩ theo ngưỡng"),
          EN(
            "Both structures compare a degree or quantity against a requirement; too crosses the upper limit, enough reaches the needed minimum.",
            "Cả hai so sánh mức/lượng với một yêu cầu; too vượt giới hạn trên, enough đạt mức tối thiểu cần thiết.",
          ),
          "The box is too heavy to lift. / It's light enough to carry.",
        ),
      ],
      comparisons: [
        compare(
          EN("Too vs very", "Too và very"),
          {
            label: "too",
            example: "It's too expensive.",
            meaning: EN(
              "Exceeds an acceptable limit; implies a problem/consequence.",
              "Vượt ngưỡng chấp nhận; hàm ý vấn đề/hệ quả.",
            ),
          },
          {
            label: "very",
            example: "It's very expensive.",
            meaning: EN(
              "High degree only; no necessary implication of excess.",
              "Chỉ mức độ cao; không nhất thiết hàm ý vượt ngưỡng.",
            ),
          },
          EN(
            "Too is not just a stronger very; it adds the idea of excess relative to a goal or standard.",
            "Too không chỉ là very mạnh hơn; nó thêm ý vượt quá ngưỡng so với mục tiêu/tiêu chuẩn.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "enough fast",
          "fast enough",
          EN(
            "Enough follows an adjective/adverb but precedes a noun.",
            "Enough đứng sau tính từ/trạng từ nhưng đứng trước danh từ.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Choose order: ‘We don't have ___ to finish.’ (time enough / enough time)",
          "Chọn trật tự: ‘We don't have ___ to finish.’ (time enough / enough time)",
        ),
        "enough time",
        EN("Enough comes before a noun.", "Enough đứng trước danh từ."),
      ),
    },
  ),

  "comparative-structures": lesson(
    EN(
      "Advanced comparison can express linked change, gradual change and repeated increase/decrease—not just a single A-versus-B comparison.",
      "So sánh nâng cao có thể diễn tả hai thay đổi liên hệ, thay đổi dần và tăng/giảm lặp lại—không chỉ so sánh A với B một lần.",
    ),
    {
      aliases: ["the more the more", "more and more", "increasingly", "comparative structures"],
      forms: [
        form(
          EN("Linked change", "Hai thay đổi liên hệ"),
          "the + comparative..., the + comparative...",
          "The more you practise, the easier it becomes.",
        ),
        form(
          EN("Repeated change", "Thay đổi tăng dần"),
          "comparative + and + comparative",
          "Prices are getting higher and higher.",
        ),
        form(
          EN("Gradual degree", "Mức độ tăng dần"),
          "increasingly + adjective",
          "The issue is increasingly important.",
        ),
      ],
      uses: [
        use(
          EN("Show dynamic relationships", "Diễn tả quan hệ động"),
          EN(
            "These patterns are useful when two variables move together or one quality changes progressively over time.",
            "Các mẫu này hữu ích khi hai biến thay đổi cùng nhau hoặc một thuộc tính thay đổi dần theo thời gian.",
          ),
          "The longer we wait, the more expensive it gets.",
        ),
      ],
      comparisons: [
        compare(
          EN("The more ... the more vs more and more", "The more ... the more và more and more"),
          {
            label: "linked",
            example: "The faster we grow, the harder hiring becomes.",
            meaning: EN("Connects two changing variables.", "Liên kết hai biến đang thay đổi."),
          },
          {
            label: "single trend",
            example: "Hiring is becoming harder and harder.",
            meaning: EN("One quality changes progressively.", "Một thuộc tính thay đổi dần."),
          },
          EN(
            "Use the paired the-comparative pattern for correlation; repeated comparatives for one trend.",
            "Dùng mẫu the-comparative kép cho quan hệ tương quan; so sánh lặp cho một xu hướng.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "The more you practise, easier it gets.",
          "The more you practise, the easier it gets.",
          EN(
            "Both halves of the paired structure require the + comparative.",
            "Cả hai vế của cấu trúc cặp đều cần the + comparative.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Complete: ‘The earlier we leave, ___ the traffic will be.’ (light)",
          "Hoàn thành: ‘The earlier we leave, ___ the traffic will be.’ (light)",
        ),
        "the lighter",
        EN(
          "The paired comparative requires the + comparative in the result clause.",
          "Cấu trúc so sánh cặp cần the + comparative ở mệnh đề kết quả.",
        ),
      ),
    },
  ),
};

const PREPOSITION_LINKING_LESSONS: GrammarLessonMap = {
  "prepositions-time": lesson(
    EN(
      "Time prepositions map different kinds of temporal relationships: points, days, larger periods, duration, starting points and deadlines.",
      "Giới từ thời gian ánh xạ các quan hệ khác nhau: mốc, ngày, khoảng lớn, thời lượng, điểm bắt đầu và hạn chót.",
    ),
    {
      aliases: ["at on in time", "for since", "by until", "during"],
      forms: [
        form(
          EN("Point / day / period", "Mốc / ngày / khoảng"),
          "at + clock · on + day/date · in + month/year/period",
          "at 8 · on Monday · in August",
        ),
        form(
          EN("Duration / start", "Thời lượng / điểm bắt đầu"),
          "for + duration · since + starting point",
          "for three years · since 2023",
        ),
        form(
          EN("Deadline / continuation", "Hạn chót / kéo dài tới"),
          "by + deadline · until + end point",
          "by Friday · until Friday",
        ),
      ],
      uses: [
        use(
          EN("Name the time relationship first", "Xác định quan hệ thời gian trước"),
          EN(
            "Do not memorize a single translation for each preposition; ask whether you mean a point, span, start, deadline or continuation.",
            "Không học một bản dịch cố định cho mỗi giới từ; hãy hỏi bạn đang nói mốc, khoảng, điểm bắt đầu, hạn chót hay kéo dài tới đâu.",
          ),
          "I've worked here since May, and I'll stay until December.",
        ),
      ],
      comparisons: [
        compare(
          EN("By vs until", "By và until"),
          {
            label: "by",
            example: "Finish it by Friday.",
            meaning: EN("Any time no later than Friday.", "Hoàn tất vào hoặc trước thứ Sáu."),
          },
          {
            label: "until",
            example: "Work on it until Friday.",
            meaning: EN("Continue the activity up to Friday.", "Tiếp tục hoạt động cho tới thứ Sáu."),
          },
          EN(
            "By marks a deadline; until marks continuation to an endpoint.",
            "By đánh dấu hạn chót; until đánh dấu sự kéo dài tới điểm kết thúc.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "I've lived here since three years.",
          "I've lived here for three years.",
          EN(
            "Since takes a starting point; for takes a duration.",
            "Since đi với điểm bắt đầu; for đi với khoảng thời gian.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN("Choose: ‘Please send it ___ 5 p.m.’ (by / until)", "Chọn: ‘Please send it ___ 5 p.m.’ (by / until)"),
        "by",
        EN(
          "Sending is a completion deadline, not an activity continuing to 5 p.m.",
          "Việc gửi có hạn hoàn thành, không phải hoạt động kéo dài tới 5 giờ.",
        ),
      ),
    },
  ),

  "prepositions-place": lesson(
    EN(
      "Place prepositions encode spatial scale and relationship: at treats a point, in an enclosed/area space, on a surface; others locate relative positions.",
      "Giới từ nơi chốn mã hóa quy mô và quan hệ không gian: at xem như một điểm, in là không gian/khu vực bao quanh, on là bề mặt; các giới từ khác xác định vị trí tương đối.",
    ),
    {
      aliases: ["at in on place", "above below between", "prepositions place"],
      forms: [
        form(EN("Point", "Điểm"), "at + point/location", "at the entrance"),
        form(EN("Area/enclosure", "Khu vực/bên trong"), "in + area/container", "in the room · in Vietnam"),
        form(EN("Surface", "Bề mặt"), "on + surface/line", "on the table · on the coast"),
      ],
      uses: [
        use(
          EN("Choose the spatial model, not the Vietnamese word", "Chọn mô hình không gian, không dịch từng từ"),
          EN(
            "The same real-world place can take different prepositions when conceptualized as a point, building interior or event.",
            "Cùng một địa điểm thực tế có thể dùng giới từ khác nhau khi được xem như điểm, bên trong tòa nhà hay sự kiện.",
          ),
          "at the airport / in the airport terminal",
        ),
      ],
      comparisons: [
        compare(
          EN("Above vs over", "Above và over"),
          {
            label: "above",
            example: "The temperature is above 30°C.",
            meaning: EN(
              "Higher than; no necessary direct vertical relation.",
              "Cao hơn; không nhất thiết thẳng đứng trực tiếp.",
            ),
          },
          {
            label: "over",
            example: "A lamp hangs over the table.",
            meaning: EN("Often directly higher/covering/across.", "Thường ở ngay phía trên/bao phủ/băng qua."),
          },
          EN(
            "Spatial prepositions overlap, but each highlights a different relationship.",
            "Các giới từ không gian có vùng nghĩa giao nhau nhưng mỗi từ nhấn mạnh quan hệ khác nhau.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "at the room",
          "in the room",
          EN(
            "A room is normally conceptualized as an enclosed space, so use in.",
            "Room thường được xem là không gian bao quanh nên dùng in.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN("Choose: ‘The keys are ___ the desk.’ (in / on)", "Chọn: ‘The keys are ___ the desk.’ (in / on)"),
        "on",
        EN("The desk is treated as a supporting surface.", "Bàn được xem là bề mặt nâng đỡ."),
      ),
    },
  ),

  "prepositions-movement": lesson(
    EN(
      "Movement prepositions describe the path, not just the destination: to targets a destination, into/onto cross a boundary, through travels inside, across crosses a surface/area.",
      "Giới từ chuyển động mô tả đường đi, không chỉ đích đến: to hướng tới đích, into/onto vượt ranh giới, through đi bên trong, across băng qua bề mặt/khu vực.",
    ),
    {
      aliases: ["to into onto through across along", "movement prepositions"],
      forms: [
        form(EN("Destination", "Đích đến"), "move + to + destination", "We drove to the station."),
        form(
          EN("Boundary crossing", "Vượt ranh giới"),
          "move + into/onto + space/surface",
          "She walked into the room.",
        ),
        form(EN("Path", "Đường đi"), "through/across/along + path", "We walked through the tunnel."),
      ],
      uses: [
        use(
          EN("Imagine the path geometry", "Hình dung hình học của đường đi"),
          EN(
            "Choose the preposition by whether movement enters, crosses, follows or passes inside a space.",
            "Chọn giới từ theo việc chuyển động đi vào, băng qua, men theo hay đi xuyên bên trong không gian.",
          ),
          "run across the field · walk along the river",
        ),
      ],
      comparisons: [
        compare(
          EN("Into vs in", "Into và in"),
          {
            label: "into",
            example: "She went into the office.",
            meaning: EN("Movement crosses from outside to inside.", "Chuyển động từ ngoài vào trong."),
          },
          { label: "in", example: "She is in the office.", meaning: EN("Static location.", "Vị trí tĩnh.") },
          EN(
            "Into encodes movement/change of location; in describes location.",
            "Into mã hóa chuyển động/thay đổi vị trí; in mô tả vị trí.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "He walked in the room. (intended: entered)",
          "He walked into the room.",
          EN(
            "Use into when the movement crosses the boundary into the room.",
            "Dùng into khi chuyển động vượt ranh giới để đi vào phòng.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Choose: ‘They swam ___ the river to the other side.’ (across / along)",
          "Chọn: ‘They swam ___ the river to the other side.’ (across / along)",
        ),
        "across",
        EN("The movement crosses from one side to the other.", "Chuyển động băng từ bờ này sang bờ kia."),
      ),
    },
  ),

  "dependent-prepositions": lesson(
    EN(
      "Some verbs, adjectives and nouns select a particular preposition as part of their lexical pattern; learn the combination, not a translated preposition in isolation.",
      "Một số động từ, tính từ và danh từ chọn giới từ cụ thể như một phần mẫu từ vựng; hãy học cả tổ hợp thay vì dịch giới từ riêng lẻ.",
    ),
    {
      aliases: ["dependent prepositions", "interested in", "depend on", "responsible for"],
      forms: [
        form(EN("Verb pattern", "Mẫu động từ"), "verb + fixed preposition", "depend on · belong to · apply for"),
        form(
          EN("Adjective pattern", "Mẫu tính từ"),
          "adjective + fixed preposition",
          "interested in · responsible for",
        ),
        form(EN("Noun pattern", "Mẫu danh từ"), "noun + fixed preposition", "reason for · increase in"),
      ],
      uses: [
        use(
          EN("Store as chunks", "Lưu như cụm cố định"),
          EN(
            "Meaning often does not predict the preposition reliably, so exposure and chunk learning are more effective than rule translation.",
            "Nghĩa thường không dự đoán được giới từ một cách đáng tin cậy, nên học theo cụm và tiếp xúc thực tế hiệu quả hơn dịch quy tắc.",
          ),
          "She's good at explaining complex ideas.",
        ),
      ],
      comparisons: [
        compare(
          EN("Same word, different preposition", "Cùng từ, khác giới từ"),
          {
            label: "agree with",
            example: "I agree with you.",
            meaning: EN("Agree with a person/opinion.", "Đồng ý với người/ý kiến."),
          },
          {
            label: "agree on",
            example: "We agreed on a date.",
            meaning: EN("Reach agreement about a topic/choice.", "Đạt thỏa thuận về chủ đề/lựa chọn."),
          },
          EN(
            "A preposition can select a different relationship, so memorize the complete pattern with an example.",
            "Giới từ có thể chọn quan hệ khác nhau, nên học cả mẫu đầy đủ kèm ví dụ.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "I'm interested on AI.",
          "I'm interested in AI.",
          EN("Interested conventionally selects in.", "Interested theo quy ước đi với in."),
        ),
      ],
      quickCheck: quickCheck(
        EN("Complete: ‘She is responsible ___ the budget.’", "Hoàn thành: ‘She is responsible ___ the budget.’"),
        "for",
        EN(
          "Responsible selects the preposition for in this meaning.",
          "Responsible đi với giới từ for trong nghĩa này.",
        ),
      ),
    },
  ),

  "prepositional-phrases": lesson(
    EN(
      "A prepositional phrase consists of a preposition plus its complement and can modify a noun, a verb phrase or a whole clause.",
      "Cụm giới từ gồm giới từ và bổ ngữ của nó, có thể bổ nghĩa cho danh từ, cụm động từ hoặc toàn mệnh đề.",
    ),
    {
      aliases: ["prepositional phrase", "pp modifier", "preposition complement"],
      forms: [
        form(
          EN("Structure", "Cấu trúc"),
          "preposition + noun phrase/-ing clause",
          "in the office · after finishing work",
        ),
        form(EN("Noun modifier", "Bổ nghĩa danh từ"), "noun + PP", "the report on climate policy"),
        form(EN("Clause modifier", "Bổ nghĩa mệnh đề"), "PP, clause / clause + PP", "After lunch, we continued."),
      ],
      uses: [
        use(
          EN("Identify attachment", "Xác định cụm giới từ gắn vào đâu"),
          EN(
            "Meaning can change depending on whether the phrase modifies a noun or the action.",
            "Nghĩa có thể thay đổi tùy cụm giới từ bổ nghĩa cho danh từ hay hành động.",
          ),
          "I saw the man with a telescope. (who has the telescope?)",
        ),
      ],
      comparisons: [
        compare(
          EN("Noun modifier vs adverbial", "Bổ nghĩa danh từ và trạng ngữ"),
          {
            label: "noun",
            example: "the book on the table",
            meaning: EN("On the table identifies/describes the book.", "On the table xác định/mô tả quyển sách."),
          },
          {
            label: "adverbial",
            example: "I read the book on the train.",
            meaning: EN("On the train locates the reading event.", "On the train xác định nơi diễn ra việc đọc."),
          },
          EN(
            "Ask what the phrase attaches to: a noun or the event/clause.",
            "Hỏi cụm giới từ gắn với gì: danh từ hay sự kiện/mệnh đề.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "After finish the work, we left.",
          "After finishing the work, we left.",
          EN("A verb after a preposition normally takes the -ing form.", "Động từ sau giới từ thường dùng dạng -ing."),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "In ‘the people in the lobby’, what does ‘in the lobby’ modify?",
          "Trong ‘the people in the lobby’, ‘in the lobby’ bổ nghĩa cho gì?",
        ),
        "the people",
        EN("The prepositional phrase identifies which people.", "Cụm giới từ xác định nhóm người nào."),
      ),
    },
  ),

  "preposition-stranding": lesson(
    EN(
      "English often leaves a preposition at the end when its complement is moved to the front in a question or relative clause; formal style may front the preposition instead.",
      "Tiếng Anh thường để giới từ ở cuối khi bổ ngữ của nó được đưa lên đầu trong câu hỏi hoặc mệnh đề quan hệ; văn phong trang trọng có thể đưa giới từ lên trước.",
    ),
    {
      aliases: ["preposition stranding", "who did you talk to", "to whom"],
      forms: [
        form(EN("Question", "Câu hỏi"), "Wh + auxiliary + S + V + preposition?", "Who were you talking to?"),
        form(EN("Relative", "Mệnh đề quan hệ"), "relative/Ø + clause + preposition", "the person I spoke to"),
        form(
          EN("Formal fronting", "Đưa giới từ lên trước trang trọng"),
          "preposition + whom/which",
          "the person to whom I spoke",
        ),
      ],
      uses: [
        use(
          EN("Choose natural register", "Chọn register tự nhiên"),
          EN(
            "Stranding is normal in everyday English; preposition fronting is more formal and cannot normally use that or zero relative.",
            "Để giới từ cuối rất tự nhiên trong tiếng Anh hằng ngày; đưa giới từ lên trước trang trọng hơn và thường không đi với that hoặc zero relative.",
          ),
          "Which team are you working with?",
        ),
      ],
      comparisons: [
        compare(
          EN("Stranded vs fronted", "Giới từ cuối và giới từ đưa lên trước"),
          {
            label: "natural",
            example: "the issue we talked about",
            meaning: EN("Common everyday style.", "Phong cách hằng ngày phổ biến."),
          },
          {
            label: "formal",
            example: "the issue about which we talked",
            meaning: EN("Formal written style.", "Phong cách viết trang trọng."),
          },
          EN(
            "Both are grammatical; choose according to register and relative-word constraints.",
            "Cả hai đều đúng; chọn theo phong cách và giới hạn của relative word.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "the person to that I spoke",
          "the person that I spoke to / the person to whom I spoke",
          EN(
            "After a fronted preposition, use whom/which rather than that.",
            "Sau giới từ đưa lên trước, dùng whom/which thay vì that.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Make natural spoken English: ‘To whom did you send it?’",
          "Chuyển sang tiếng Anh nói tự nhiên: ‘To whom did you send it?’",
        ),
        "Who did you send it to?",
        EN(
          "Everyday questions commonly strand the preposition at the end.",
          "Câu hỏi hằng ngày thường để giới từ ở cuối.",
        ),
      ),
    },
  ),

  "coordinating-conjunctions": lesson(
    EN(
      "Coordinating conjunctions join elements of equal grammatical status; when joining independent clauses, punctuation helps show the boundary.",
      "Liên từ đẳng lập nối các thành phần có địa vị ngữ pháp ngang nhau; khi nối hai mệnh đề độc lập, dấu câu giúp thể hiện ranh giới.",
    ),
    {
      aliases: ["and but or so yet", "coordinating conjunctions", "fanboys"],
      forms: [
        form(EN("Words/phrases", "Từ/cụm"), "X + and/or/but + X", "safe and reliable"),
        form(
          EN("Independent clauses", "Hai mệnh đề độc lập"),
          "clause, conjunction + clause",
          "It was late, but we continued.",
        ),
      ],
      uses: [
        use(
          EN("Match grammatical level", "Ghép cùng cấp ngữ pháp"),
          EN(
            "Coordination works best when both sides are structurally parallel: word with word, phrase with phrase, clause with clause.",
            "Phối hợp hiệu quả nhất khi hai vế song song về cấu trúc: từ với từ, cụm với cụm, mệnh đề với mệnh đề.",
          ),
          "We need to reduce costs and improve reliability.",
        ),
      ],
      comparisons: [
        compare(
          EN("But vs yet", "But và yet"),
          { label: "but", example: "It's simple but effective.", meaning: EN("General contrast.", "Đối lập chung.") },
          {
            label: "yet",
            example: "It's simple, yet it solves a hard problem.",
            meaning: EN("Often highlights surprising contrast.", "Thường nhấn mạnh sự đối lập bất ngờ."),
          },
          EN(
            "Both coordinate contrast; yet often adds a stronger sense of unexpectedness.",
            "Cả hai nối ý đối lập; yet thường thêm sắc thái bất ngờ mạnh hơn.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "We need to reduce costs and reliability must improve.",
          "We need to reduce costs and improve reliability.",
          EN(
            "Parallel coordinated elements should use matching grammatical structures.",
            "Các thành phần phối hợp song song nên dùng cấu trúc ngữ pháp tương ứng.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Choose: ‘The plan is risky, ___ it may work.’ (but / because)",
          "Chọn: ‘The plan is risky, ___ it may work.’ (but / because)",
        ),
        "but",
        EN(
          "The two clauses express contrast and have equal status.",
          "Hai mệnh đề diễn tả đối lập và có địa vị ngang nhau.",
        ),
      ),
    },
  ),

  "subordinating-conjunctions": lesson(
    EN(
      "A subordinating conjunction turns one clause into a dependent clause and signals its relationship to the main clause: time, reason, condition, contrast or purpose.",
      "Liên từ phụ thuộc biến một mệnh đề thành mệnh đề phụ và báo quan hệ của nó với mệnh đề chính: thời gian, lý do, điều kiện, tương phản hoặc mục đích.",
    ),
    {
      aliases: ["because although when if while", "subordinating conjunction"],
      forms: [
        form(
          EN("Dependent first", "Mệnh đề phụ đứng trước"),
          "subordinator + dependent clause, main clause",
          "Although it was late, we continued.",
        ),
        form(
          EN("Main first", "Mệnh đề chính đứng trước"),
          "main clause + subordinator + dependent clause",
          "We continued because the issue was urgent.",
        ),
      ],
      uses: [
        use(
          EN("Name the logical relationship", "Xác định quan hệ logic"),
          EN(
            "Choose the conjunction by meaning first—cause, time, concession, condition—not by memorizing sentence position.",
            "Chọn liên từ theo nghĩa trước—nguyên nhân, thời gian, nhượng bộ, điều kiện—không học theo vị trí câu.",
          ),
          "If the test passes, we'll deploy.",
        ),
      ],
      comparisons: [
        compare(
          EN("Because vs so", "Because và so"),
          {
            label: "because",
            example: "We stayed because it was raining.",
            meaning: EN("Introduces the cause as a dependent clause.", "Giới thiệu nguyên nhân bằng mệnh đề phụ."),
          },
          {
            label: "so",
            example: "It was raining, so we stayed.",
            meaning: EN("Coordinates a result clause.", "Phối hợp một mệnh đề kết quả."),
          },
          EN(
            "Because subordinates the reason; so coordinates the result.",
            "Because tạo mệnh đề phụ chỉ lý do; so nối mệnh đề kết quả ngang hàng.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "Because it was raining. We stayed home. (as one intended sentence)",
          "Because it was raining, we stayed home.",
          EN(
            "A dependent because-clause normally needs a main clause to complete the sentence.",
            "Mệnh đề phụ với because thường cần mệnh đề chính để tạo câu hoàn chỉnh.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Combine with although: ‘The task was hard. We finished it.’",
          "Nối với although: ‘The task was hard. We finished it.’",
        ),
        "Although the task was hard, we finished it.",
        EN("Although introduces a concessive dependent clause.", "Although giới thiệu mệnh đề phụ chỉ nhượng bộ."),
      ),
    },
  ),

  "correlative-conjunctions": lesson(
    EN(
      "Correlative conjunctions work in pairs and require parallel structures on both sides: both...and, either...or, neither...nor, not only...but also.",
      "Liên từ tương liên hoạt động theo cặp và yêu cầu hai vế song song về cấu trúc: both...and, either...or, neither...nor, not only...but also.",
    ),
    {
      aliases: ["both and either or neither nor not only but also", "correlative conjunctions"],
      forms: [
        form(EN("Inclusive", "Bao gồm"), "both X and Y", "both fast and reliable"),
        form(EN("Alternative", "Lựa chọn"), "either X or Y", "either call or email"),
        form(EN("Negative pair", "Cặp phủ định"), "neither X nor Y", "neither cheap nor simple"),
      ],
      uses: [
        use(
          EN("Keep both slots parallel", "Giữ hai vị trí song song"),
          EN(
            "The paired markers should introduce matching grammatical units to make the relation immediately clear.",
            "Hai dấu hiệu trong cặp nên giới thiệu các đơn vị ngữ pháp tương ứng để quan hệ rõ ngay.",
          ),
          "She not only designed the feature but also tested it.",
        ),
      ],
      comparisons: [
        compare(
          EN("Either...or vs neither...nor", "Either...or và neither...nor"),
          {
            label: "either/or",
            example: "Either Lee or Maya will present.",
            meaning: EN("One of the alternatives.", "Một trong các lựa chọn."),
          },
          {
            label: "neither/nor",
            example: "Neither Lee nor Maya is available.",
            meaning: EN("Both alternatives are excluded.", "Cả hai lựa chọn đều bị loại."),
          },
          EN("Either/or selects; neither/nor rejects both.", "Either/or chọn một; neither/nor loại cả hai."),
        ),
      ],
      mistakes: [
        mistake(
          "She likes both reading and to swim.",
          "She likes both reading and swimming.",
          EN("The two coordinated elements should be parallel.", "Hai thành phần được nối nên song song về cấu trúc."),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Complete: ‘The tool is not only fast ___ also reliable.’",
          "Hoàn thành: ‘The tool is not only fast ___ also reliable.’",
        ),
        "but",
        EN("The fixed pair is not only ... but also.", "Cặp cố định là not only ... but also."),
      ),
    },
  ),

  "linking-adverbials": lesson(
    EN(
      "Linking adverbials connect whole propositions across sentence boundaries and signal relations such as contrast, result, addition or sequence.",
      "Linking adverbial nối toàn bộ các mệnh đề/phát biểu qua ranh giới câu và báo quan hệ như tương phản, kết quả, bổ sung hoặc trình tự.",
    ),
    {
      aliases: ["however therefore moreover nevertheless", "linking adverbials", "conjunctive adverb"],
      forms: [
        form(
          EN("New sentence", "Câu mới"),
          "Sentence. However/Therefore, sentence.",
          "The test failed. However, the data was useful.",
        ),
        form(
          EN("Semicolon", "Dấu chấm phẩy"),
          "clause; however, clause",
          "The test failed; however, the data was useful.",
        ),
      ],
      uses: [
        use(
          EN("Signal discourse logic explicitly", "Báo logic diễn ngôn rõ ràng"),
          EN(
            "These words guide the reader between complete ideas; they are not ordinary coordinating conjunctions.",
            "Các từ này dẫn người đọc giữa các ý hoàn chỉnh; chúng không phải liên từ đẳng lập thông thường.",
          ),
          "Costs rose. Therefore, we changed the plan.",
        ),
      ],
      comparisons: [
        compare(
          EN("However vs but", "However và but"),
          {
            label: "but",
            example: "It was late, but we stayed.",
            meaning: EN("Coordinating conjunction inside one sentence.", "Liên từ đẳng lập trong một câu."),
          },
          {
            label: "however",
            example: "It was late. However, we stayed.",
            meaning: EN(
              "Linking adverbial connecting complete propositions.",
              "Trạng từ liên kết nối các phát biểu hoàn chỉnh.",
            ),
          },
          EN(
            "Do not punctuate however exactly like but when it links two independent clauses.",
            "Không chấm câu however giống hệt but khi nó nối hai mệnh đề độc lập.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "It was late, however we stayed.",
          "It was late; however, we stayed. / It was late. However, we stayed.",
          EN(
            "A comma alone cannot normally join two independent clauses with however.",
            "Chỉ một dấu phẩy thường không thể nối hai mệnh đề độc lập bằng however.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Choose punctuation: ‘Demand fell ___ therefore, prices dropped.’",
          "Chọn dấu câu: ‘Demand fell ___ therefore, prices dropped.’",
        ),
        ";",
        EN(
          "A semicolon can connect the two independent clauses before the linking adverbial.",
          "Dấu chấm phẩy có thể nối hai mệnh đề độc lập trước linking adverbial.",
        ),
      ),
    },
  ),

  "concession-contrast": lesson(
    EN(
      "Concession says ‘this fact is true, but it does not prevent the unexpected result’; choose clause markers or noun/-ing markers according to the grammar that follows.",
      "Nhượng bộ nói ‘điều này đúng, nhưng không ngăn kết quả trái kỳ vọng’; chọn dấu hiệu đi với mệnh đề hay danh từ/-ing tùy cấu trúc theo sau.",
    ),
    {
      aliases: ["although even though despite in spite of", "concession contrast"],
      forms: [
        form(EN("Clause", "Mệnh đề"), "although/even though + S + V", "Although it was expensive, we bought it."),
        form(EN("Noun/-ing", "Danh từ/-ing"), "despite/in spite of + noun/V-ing", "Despite the cost, we bought it."),
        form(
          EN("Strong concession", "Nhượng bộ mạnh"),
          "even though + clause",
          "Even though it was risky, they continued.",
        ),
      ],
      uses: [
        use(
          EN("Match marker to complement type", "Ghép dấu hiệu với loại thành phần theo sau"),
          EN(
            "Although/even though take clauses; despite/in spite of take noun phrases or -ing clauses unless followed by the fact that.",
            "Although/even though đi với mệnh đề; despite/in spite of đi với cụm danh từ hoặc -ing, trừ cấu trúc the fact that.",
          ),
          "In spite of being tired, she finished the report.",
        ),
      ],
      comparisons: [
        compare(
          EN("Although vs despite", "Although và despite"),
          {
            label: "although",
            example: "Although it rained, we went out.",
            meaning: EN("Followed by a clause.", "Theo sau bởi mệnh đề."),
          },
          {
            label: "despite",
            example: "Despite the rain, we went out.",
            meaning: EN("Followed by noun/-ing.", "Theo sau bởi danh từ/-ing."),
          },
          EN(
            "Meaning is similar; grammar after the marker is different.",
            "Nghĩa tương tự; cấu trúc theo sau dấu hiệu khác nhau.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "Despite it was raining, we went out.",
          "Although it was raining, we went out. / Despite the rain, we went out.",
          EN(
            "Despite does not directly take a finite clause.",
            "Despite không trực tiếp đi với mệnh đề có động từ chia thì.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Rewrite with despite: ‘Although she was tired, she kept working.’",
          "Viết lại với despite: ‘Although she was tired, she kept working.’",
        ),
        "Despite being tired, she kept working.",
        EN(
          "Despite takes an -ing/noun phrase rather than a finite clause.",
          "Despite đi với cụm -ing/danh từ thay vì mệnh đề chia thì.",
        ),
      ),
    },
  ),

  "reason-result-purpose": lesson(
    EN(
      "Keep three meanings separate: reason explains why, result states what followed, and purpose states the intended goal.",
      "Tách ba nghĩa: reason giải thích vì sao, result nêu điều xảy ra sau đó, purpose nêu mục đích dự định.",
    ),
    {
      aliases: ["because so so that in order to", "reason result purpose"],
      forms: [
        form(EN("Reason", "Lý do"), "because + clause / because of + noun", "We left because it was late."),
        form(EN("Result", "Kết quả"), "clause, so + clause", "It was late, so we left."),
        form(EN("Purpose", "Mục đích"), "to/in order to + V1 · so that + clause", "We left early to avoid traffic."),
      ],
      uses: [
        use(
          EN("Ask cause, consequence or intention", "Hỏi nguyên nhân, hệ quả hay ý định"),
          EN(
            "Many learner errors come from using a connector with the wrong semantic direction.",
            "Nhiều lỗi xuất phát từ việc dùng từ nối sai hướng nghĩa.",
          ),
          "Because demand fell, prices dropped. / Demand fell, so prices dropped.",
        ),
      ],
      comparisons: [
        compare(
          EN("So vs so that", "So và so that"),
          {
            label: "so",
            example: "It was cold, so I closed the window.",
            meaning: EN("Result/consequence.", "Kết quả/hệ quả."),
          },
          {
            label: "so that",
            example: "I closed the window so that the room would stay warm.",
            meaning: EN("Purpose/intended result.", "Mục đích/kết quả mong muốn."),
          },
          EN(
            "So reports what happened; so that explains the goal behind an action.",
            "So nêu điều đã xảy ra; so that giải thích mục tiêu của hành động.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "Because of it was raining, we stayed home.",
          "Because it was raining, we stayed home. / Because of the rain, we stayed home.",
          EN(
            "Because takes a clause; because of takes a noun phrase.",
            "Because đi với mệnh đề; because of đi với cụm danh từ.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Choose: ‘I wrote it down ___ I wouldn't forget.’ (so / so that)",
          "Chọn: ‘I wrote it down ___ I wouldn't forget.’ (so / so that)",
        ),
        "so that",
        EN(
          "The second clause expresses the purpose of writing it down.",
          "Mệnh đề thứ hai diễn tả mục đích của việc ghi lại.",
        ),
      ),
    },
  ),
};

const CLAUSE_LESSONS: GrammarLessonMap = {
  "independent-dependent": lesson(
    EN(
      "An independent clause can stand as a complete sentence; a dependent clause has a subject and verb but is grammatically attached to a larger clause.",
      "Mệnh đề độc lập có thể đứng thành câu hoàn chỉnh; mệnh đề phụ có chủ ngữ và động từ nhưng về ngữ pháp phụ thuộc vào mệnh đề lớn hơn.",
    ),
    {
      aliases: ["independent dependent clause", "main subordinate clause", "sentence fragment"],
      forms: [
        form(EN("Independent", "Độc lập"), "S + finite V + complete proposition", "The server restarted."),
        form(EN("Dependent", "Phụ thuộc"), "subordinator/relative word + S + V...", "because the server restarted"),
      ],
      uses: [
        use(
          EN("Check completeness and attachment", "Kiểm tra tính hoàn chỉnh và quan hệ phụ thuộc"),
          EN(
            "A dependent clause may carry a clear meaning, but its marker signals that it belongs to another clause.",
            "Mệnh đề phụ có thể mang nghĩa rõ, nhưng dấu hiệu của nó cho biết nó thuộc về mệnh đề khác.",
          ),
          "Because the server restarted, the alerts stopped.",
        ),
      ],
      comparisons: [
        compare(
          EN("Clause vs phrase", "Mệnh đề và cụm"),
          {
            label: "Clause",
            example: "because prices increased",
            meaning: EN("Contains a subject + finite verb.", "Có chủ ngữ + động từ chia thì."),
          },
          {
            label: "Phrase",
            example: "because of higher prices",
            meaning: EN("No finite subject–verb structure.", "Không có cấu trúc chủ ngữ–động từ chia thì."),
          },
          EN(
            "Finite verb structure is the key clue for identifying a clause.",
            "Động từ chia thì là dấu hiệu chính để nhận diện mệnh đề.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "Although the test passed. (intended complete sentence)",
          "Although the test passed, we delayed the release.",
          EN(
            "Although marks a dependent clause that normally needs a main clause.",
            "Although đánh dấu mệnh đề phụ thường cần mệnh đề chính.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Is ‘when the meeting ended’ independent or dependent?",
          "‘when the meeting ended’ là mệnh đề độc lập hay phụ?",
        ),
        "dependent",
        EN(
          "When subordinates the clause to another time relationship.",
          "When làm mệnh đề phụ thuộc vào một quan hệ thời gian với mệnh đề khác.",
        ),
      ),
    },
  ),

  "noun-clauses": lesson(
    EN(
      "A noun clause is a full clause occupying a noun position—subject, object or complement—so embedded questions use statement word order.",
      "Noun clause là một mệnh đề đầy đủ chiếm vị trí của danh từ—chủ ngữ, tân ngữ hoặc bổ ngữ—vì vậy câu hỏi nhúng dùng trật tự câu trần thuật.",
    ),
    {
      aliases: ["noun clause", "embedded question", "that whether if clause"],
      forms: [
        form(EN("That-clause", "Mệnh đề that"), "verb/adjective + (that) + S + V", "I think that she's right."),
        form(EN("Wh-clause", "Mệnh đề wh"), "verb + wh + S + V", "I don't know where he lives."),
        form(EN("Whether/if", "Whether/if"), "whether/if + S + V", "We asked whether it was ready."),
      ],
      uses: [
        use(
          EN("Embed information inside a larger sentence", "Nhúng thông tin vào câu lớn hơn"),
          EN(
            "Once a question becomes a noun clause, it loses direct-question inversion.",
            "Khi câu hỏi trở thành noun clause, nó không còn đảo ngữ như câu hỏi trực tiếp.",
          ),
          "Where is she? → I wonder where she is.",
        ),
      ],
      comparisons: [
        compare(
          EN("Direct vs embedded question", "Câu hỏi trực tiếp và nhúng"),
          {
            label: "Direct",
            example: "Where does he work?",
            meaning: EN(
              "Question order with auxiliary inversion/do-support.",
              "Trật tự câu hỏi với đảo trợ động từ/do-support.",
            ),
          },
          {
            label: "Embedded",
            example: "Do you know where he works?",
            meaning: EN("Statement order inside the noun clause.", "Trật tự câu trần thuật bên trong noun clause."),
          },
          EN(
            "The outer clause carries the question grammar; the embedded clause stays in statement order.",
            "Mệnh đề ngoài mang ngữ pháp câu hỏi; mệnh đề nhúng giữ trật tự câu trần thuật.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "I don't know where does he work.",
          "I don't know where he works.",
          EN("Embedded wh-clauses use statement word order.", "Wh-clause nhúng dùng trật tự câu trần thuật."),
        ),
      ],
      quickCheck: quickCheck(
        EN("Embed: ‘When will it start?’ after ‘Do you know...’", "Nhúng ‘When will it start?’ sau ‘Do you know...’"),
        "Do you know when it will start?",
        EN("The embedded clause uses subject + auxiliary order.", "Mệnh đề nhúng dùng trật tự chủ ngữ + trợ động từ."),
      ),
    },
  ),

  "defining-relatives": lesson(
    EN(
      "A defining relative clause identifies which person or thing you mean; it is essential to the noun's reference and normally has no commas.",
      "Defining relative clause xác định người/vật nào đang được nói tới; nó cần thiết để xác định danh từ và thường không có dấu phẩy.",
    ),
    {
      aliases: ["defining relative clause", "restrictive relative", "who that which no comma"],
      forms: [
        form(EN("Subject relative", "Relative làm chủ ngữ"), "noun + who/which/that + V", "the engineer who fixed it"),
        form(
          EN("Object relative", "Relative làm tân ngữ"),
          "noun + (who/which/that/Ø) + S + V",
          "the tool (that) we use",
        ),
      ],
      uses: [
        use(
          EN("Identify the subset", "Xác định nhóm con"),
          EN(
            "The relative clause narrows a larger category to the specific person/thing intended.",
            "Mệnh đề quan hệ thu hẹp một loại lớn xuống người/vật cụ thể được nói tới.",
          ),
          "Employees who work remotely need VPN access.",
        ),
      ],
      comparisons: [
        compare(
          EN("Defining vs non-defining", "Defining và non-defining"),
          {
            label: "Defining",
            example: "The students who passed can leave.",
            meaning: EN("Only the students who passed.", "Chỉ những sinh viên đã đỗ."),
          },
          {
            label: "Non-defining",
            example: "The students, who passed, can leave.",
            meaning: EN(
              "The whole known group passed; information is additional.",
              "Toàn bộ nhóm đã xác định đều đỗ; thông tin chỉ bổ sung.",
            ),
          },
          EN(
            "Commas can change the reference and meaning, not just the pause.",
            "Dấu phẩy có thể làm đổi phạm vi tham chiếu và nghĩa, không chỉ tạo chỗ ngắt.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "The employee, who called me yesterday, needs help. (when identifying which employee)",
          "The employee who called me yesterday needs help.",
          EN(
            "No commas when the clause is necessary to identify the employee.",
            "Không dùng dấu phẩy khi mệnh đề cần thiết để xác định nhân viên nào.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Can ‘that’ be omitted in ‘the book that I bought’?",
          "Có thể lược ‘that’ trong ‘the book that I bought’ không?",
        ),
        "Yes: the book I bought",
        EN(
          "That is the object of bought, so it can be omitted in a defining relative clause.",
          "That là tân ngữ của bought nên có thể lược trong defining relative clause.",
        ),
      ),
    },
  ),

  "nondefining-relatives": lesson(
    EN(
      "A non-defining relative clause adds extra information about an already identifiable noun; it is separated by commas and does not use that.",
      "Non-defining relative clause thêm thông tin phụ về một danh từ đã xác định; nó được ngăn bằng dấu phẩy và không dùng that.",
    ),
    {
      aliases: ["non defining relative", "nonrestrictive relative", "comma who which"],
      forms: [
        form(EN("People", "Người"), "identified noun, who + clause, ...", "Maya, who leads the team, presented first."),
        form(
          EN("Things", "Vật"),
          "identified noun, which + clause, ...",
          "The report, which was published today, is online.",
        ),
      ],
      uses: [
        use(
          EN("Add parenthetical information", "Thêm thông tin phụ chú"),
          EN(
            "The noun is already identifiable without the relative clause; removing the clause keeps the same referent.",
            "Danh từ đã xác định được ngay cả khi bỏ mệnh đề quan hệ; bỏ mệnh đề vẫn chỉ cùng đối tượng.",
          ),
          "Hanoi, which is Vietnam's capital, is expanding.",
        ),
      ],
      comparisons: [
        compare(
          EN("Non-defining vs defining", "Non-defining và defining"),
          {
            label: "Non-defining",
            example: "My laptop, which is five years old, still works.",
            meaning: EN(
              "I have a specific known laptop; age is extra information.",
              "Tôi nói về chiếc laptop cụ thể; tuổi máy chỉ là thông tin thêm.",
            ),
          },
          {
            label: "Defining",
            example: "The laptop that is five years old still works.",
            meaning: EN("The clause identifies which laptop.", "Mệnh đề xác định chiếc laptop nào."),
          },
          EN(
            "Ask whether the noun is identifiable before the relative clause; if yes and the clause is supplementary, use commas.",
            "Hỏi danh từ đã xác định trước mệnh đề quan hệ chưa; nếu rồi và mệnh đề chỉ bổ sung, dùng dấu phẩy.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "My car, that I bought last year, is electric.",
          "My car, which I bought last year, is electric.",
          EN(
            "That is not used in standard non-defining relative clauses.",
            "That không dùng trong non-defining relative clause chuẩn.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Add punctuation: ‘Mr Lee who is our director will speak.’ (one known Mr Lee)",
          "Thêm dấu câu: ‘Mr Lee who is our director will speak.’ (một Mr Lee đã xác định)",
        ),
        "Mr Lee, who is our director, will speak.",
        EN(
          "The name already identifies the person; the clause is supplementary.",
          "Tên riêng đã xác định người; mệnh đề chỉ bổ sung thông tin.",
        ),
      ),
    },
  ),

  "relative-adverbs": lesson(
    EN(
      "Where, when and why can introduce relative clauses when the antecedent represents place, time or reason; they package a prepositional relation into one relative word.",
      "Where, when và why có thể mở mệnh đề quan hệ khi tiền ngữ chỉ nơi chốn, thời gian hoặc lý do; chúng gói quan hệ giới từ vào một từ quan hệ.",
    ),
    {
      aliases: ["where when why relative clause", "relative adverbs"],
      forms: [
        form(EN("Place", "Nơi chốn"), "place + where + S + V", "the office where I work"),
        form(EN("Time", "Thời gian"), "time + when + S + V", "the year when we met"),
        form(EN("Reason", "Lý do"), "reason + why + S + V", "the reason why I left"),
      ],
      uses: [
        use(
          EN("Equivalent prepositional relative", "Tương đương cấu trúc relative có giới từ"),
          EN(
            "Where often corresponds to in/at which; when to in/on which; why to for which.",
            "Where thường tương đương in/at which; when tương đương in/on which; why tương đương for which.",
          ),
          "the room where we met = the room in which we met",
        ),
      ],
      comparisons: [
        compare(
          EN("Where vs which", "Where và which"),
          {
            label: "where",
            example: "the city where I live",
            meaning: EN("Includes the location relation.", "Bao gồm quan hệ nơi chốn."),
          },
          {
            label: "which",
            example: "the city which I visited",
            meaning: EN(
              "Which is the object of visited; no location preposition is built in.",
              "Which là tân ngữ của visited; không tự chứa quan hệ nơi chốn.",
            ),
          },
          EN(
            "Use where when the gap is a place relation, not simply because the antecedent is a place noun.",
            "Dùng where khi chỗ trống biểu thị quan hệ nơi chốn, không chỉ vì tiền ngữ là tên địa điểm.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "the city where I visited last year",
          "the city that/which I visited last year",
          EN(
            "Visit takes the city as a direct object; there is no missing in/at relation.",
            "Visit nhận city làm tân ngữ trực tiếp; không thiếu quan hệ in/at.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN("Choose: ‘the café ___ we first met’ (where / which)", "Chọn: ‘the café ___ we first met’ (where / which)"),
        "where",
        EN("The missing relation is ‘at the café’.", "Quan hệ bị thiếu là ‘at the café’."),
      ),
    },
  ),

  "adverbial-clauses": lesson(
    EN(
      "Adverbial clauses modify a main clause by locating it in time or adding reason, condition, concession, purpose, result or manner.",
      "Adverbial clause bổ nghĩa cho mệnh đề chính bằng cách đặt nó trong thời gian hoặc thêm lý do, điều kiện, nhượng bộ, mục đích, kết quả hay cách thức.",
    ),
    {
      aliases: ["adverbial clause", "time reason condition contrast purpose clause"],
      forms: [
        form(
          EN("Fronted", "Đứng đầu"),
          "subordinator + clause, main clause",
          "When the test finishes, we'll review the result.",
        ),
        form(
          EN("Final", "Đứng cuối"),
          "main clause + subordinator + clause",
          "We'll review the result when the test finishes.",
        ),
      ],
      uses: [
        use(
          EN("Treat the clause as a relation to the main event", "Xem mệnh đề như một quan hệ với sự kiện chính"),
          EN(
            "The subordinating word tells you what relation the dependent proposition has to the main proposition.",
            "Từ phụ thuộc cho biết mệnh đề phụ có quan hệ gì với mệnh đề chính.",
          ),
          "Although demand fell, revenue remained stable.",
        ),
      ],
      comparisons: [
        compare(
          EN("Clause vs adverbial phrase", "Mệnh đề trạng ngữ và cụm trạng ngữ"),
          {
            label: "Clause",
            example: "after the meeting ended",
            meaning: EN("Has subject + finite verb.", "Có chủ ngữ + động từ chia thì."),
          },
          {
            label: "Phrase",
            example: "after the meeting",
            meaning: EN("No finite clause.", "Không có mệnh đề chia thì."),
          },
          EN(
            "Both can express similar relations, but clause structure permits its own subject and tense.",
            "Cả hai có thể diễn tả quan hệ tương tự, nhưng mệnh đề có thể có chủ ngữ và thì riêng.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "When I will arrive, I'll call you.",
          "When I arrive, I'll call you.",
          EN(
            "Future time clauses normally use a present form after when, before, after, until, etc.",
            "Mệnh đề thời gian tương lai thường dùng hiện tại sau when, before, after, until, v.v.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Choose tense: ‘I'll text you when I ___ home.’ (get / will get)",
          "Chọn thì: ‘I'll text you when I ___ home.’ (get / will get)",
        ),
        "get",
        EN(
          "The future meaning is carried by the main clause; the time clause uses present simple.",
          "Nghĩa tương lai nằm ở mệnh đề chính; mệnh đề thời gian dùng hiện tại đơn.",
        ),
      ),
    },
  ),

  "participle-clauses": lesson(
    EN(
      "Participle clauses compress a subordinate clause when the understood subject is normally the same as the main-clause subject.",
      "Participle clause rút gọn mệnh đề phụ khi chủ ngữ ngầm hiểu thường trùng với chủ ngữ mệnh đề chính.",
    ),
    {
      aliases: ["participle clause", "ing clause", "having v3", "past participle clause"],
      forms: [
        form(EN("Simultaneous/active", "Đồng thời/chủ động"), "V-ing..., main clause", "Walking home, I called Maya."),
        form(
          EN("Passive/state", "Bị động/trạng thái"),
          "V3..., main clause",
          "Built in 1990, the bridge needs repairs.",
        ),
        form(
          EN("Earlier action", "Hành động xảy ra trước"),
          "Having + V3..., main clause",
          "Having finished the report, she left.",
        ),
      ],
      uses: [
        use(
          EN("Compress only when reference stays clear", "Chỉ rút gọn khi tham chiếu vẫn rõ"),
          EN(
            "The omitted subject must be recoverable, usually from the main-clause subject; otherwise you create a dangling participle.",
            "Chủ ngữ bị lược phải suy ra được, thường từ chủ ngữ mệnh đề chính; nếu không sẽ tạo dangling participle.",
          ),
          "Feeling tired, I went home.",
        ),
      ],
      comparisons: [
        compare(
          EN("Full clause vs participle clause", "Mệnh đề đầy đủ và participle clause"),
          {
            label: "Full",
            example: "Because she felt tired, Maya left.",
            meaning: EN("Explicit subject and finite verb.", "Có chủ ngữ và động từ chia thì rõ."),
          },
          {
            label: "Reduced",
            example: "Feeling tired, Maya left.",
            meaning: EN("More compact; subject Maya is shared.", "Cô đọng hơn; chủ ngữ Maya được dùng chung."),
          },
          EN(
            "Reduction is useful only when the relationship and shared subject are obvious.",
            "Rút gọn chỉ hữu ích khi quan hệ và chủ ngữ chung rõ ràng.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "Driving to work, the rain started.",
          "Driving to work, I saw the rain start. / While I was driving to work, it started raining.",
          EN(
            "The grammatical subject after the participle must be the understood subject of driving.",
            "Chủ ngữ ngữ pháp sau participle phải là chủ ngữ ngầm hiểu của driving.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN(
          "Reduce: ‘After she had finished the call, she wrote the note.’",
          "Rút gọn: ‘After she had finished the call, she wrote the note.’",
        ),
        "Having finished the call, she wrote the note.",
        EN(
          "Having + V3 marks an earlier completed action with the same subject.",
          "Having + V3 đánh dấu hành động hoàn tất trước với cùng chủ ngữ.",
        ),
      ),
    },
  ),

  "reduced-relatives": lesson(
    EN(
      "A relative clause can often be reduced when its relative pronoun is the subject and the verb can become an -ing, past-participle or to-infinitive modifier.",
      "Mệnh đề quan hệ thường có thể rút gọn khi relative pronoun làm chủ ngữ và động từ có thể chuyển thành bổ nghĩa -ing, past participle hoặc to-infinitive.",
    ),
    {
      aliases: ["reduced relative clause", "people working", "documents sent", "first person to"],
      forms: [
        form(EN("Active", "Chủ động"), "noun + V-ing phrase", "people working remotely"),
        form(EN("Passive", "Bị động"), "noun + V3 phrase", "documents sent yesterday"),
        form(EN("Infinitive", "To-infinitive"), "first/only/superlative + noun + to V", "the first person to arrive"),
      ],
      uses: [
        use(
          EN("Reduce only the right relative structure", "Chỉ rút gọn cấu trúc quan hệ phù hợp"),
          EN(
            "The reduced phrase must still clearly modify the same noun and preserve active/passive meaning.",
            "Cụm rút gọn vẫn phải bổ nghĩa rõ cho cùng danh từ và giữ nghĩa chủ động/bị động.",
          ),
          "The people who are waiting → the people waiting",
        ),
      ],
      comparisons: [
        compare(
          EN("Active vs passive reduction", "Rút gọn chủ động và bị động"),
          {
            label: "V-ing",
            example: "the team developing the app",
            meaning: EN("The team performs the action.", "Nhóm thực hiện hành động."),
          },
          {
            label: "V3",
            example: "the app developed by the team",
            meaning: EN("The noun receives the action.", "Danh từ nhận tác động."),
          },
          EN(
            "Choose -ing for active meaning and V3 for passive meaning.",
            "Chọn -ing cho nghĩa chủ động và V3 cho nghĩa bị động.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "the report writing yesterday",
          "the report written yesterday",
          EN(
            "Report receives the action write, so the reduced modifier must be passive V3.",
            "Report nhận hành động write nên bổ nghĩa rút gọn phải ở dạng bị động V3.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        EN("Reduce: ‘the students who are studying abroad’", "Rút gọn: ‘the students who are studying abroad’"),
        "the students studying abroad",
        EN(
          "The students actively perform studying, so use V-ing.",
          "Students chủ động thực hiện studying nên dùng V-ing.",
        ),
      ),
    },
  ),
};

export const STRUCTURE_GRAMMAR_LESSONS: GrammarLessonMap = Object.freeze({
  ...ADJECTIVE_ADVERB_LESSONS,
  ...PREPOSITION_LINKING_LESSONS,
  ...CLAUSE_LESSONS,
});
