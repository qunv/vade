import { compare, mistake, quickCheck, text, use } from "./lesson-builders";
import type { GrammarLessonCompletion } from "./types";

const EN = text;

export const DEEP_GRAMMAR_COMPLETIONS: Readonly<Record<string, GrammarLessonCompletion>> = Object.freeze({
  "past-continuous": {
    mistakes: [
      mistake(
        "While I cooked, the phone was ringing. (background cooking, interrupting ring)",
        "While I was cooking, the phone rang.",
        EN(
          "Use past continuous for the ongoing background and past simple for the shorter completed event.",
          "Dùng quá khứ tiếp diễn cho hành động nền đang diễn ra và quá khứ đơn cho sự kiện ngắn đã hoàn tất.",
        ),
      ),
    ],
  },
  "past-perfect": {
    quickCheck: quickCheck(
      EN(
        "Complete: ‘By the time we arrived, the meeting ___.’ (start)",
        "Hoàn thành: ‘By the time we arrived, the meeting ___.’ (start)",
      ),
      "had started",
      EN(
        "The meeting started before the later past point arrived.",
        "Cuộc họp bắt đầu trước mốc quá khứ sau là arrived.",
      ),
    ),
  },
  "past-perfect-continuous": {
    mistakes: [
      mistake(
        "He was tired because he has been working all night.",
        "He was tired because he had been working all night.",
        EN(
          "The duration leads up to a past reference point, so use had been + V-ing.",
          "Khoảng thời gian kéo dài tới một mốc quá khứ nên dùng had been + V-ing.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Complete: ‘She ___ for two hours before the doctor arrived.’ (wait)",
        "Hoàn thành: ‘She ___ for two hours before the doctor arrived.’ (wait)",
      ),
      "had been waiting",
      EN(
        "The activity continued for a duration before another past event.",
        "Hoạt động kéo dài một khoảng thời gian trước một sự kiện quá khứ khác.",
      ),
    ),
  },
  "future-will": {
    mistakes: [
      mistake(
        "Look at those clouds. It will rain. (prediction from clear present evidence)",
        "Look at those clouds. It's going to rain.",
        EN(
          "Going to is the natural choice when a prediction is based on visible present evidence.",
          "Going to tự nhiên hơn khi dự đoán dựa trên bằng chứng hiện tại nhìn thấy rõ.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN("The phone is ringing. ‘I ___ it.’ (answer)", "Điện thoại đang reo. ‘Tôi ___.’ (answer)"),
      "I'll answer",
      EN(
        "A spontaneous decision made at the moment of speaking commonly uses will.",
        "Quyết định tức thời tại lúc nói thường dùng will.",
      ),
    ),
  },
  "be-going-to": {
    mistakes: [
      mistake(
        "I am going to answering the email.",
        "I am going to answer the email.",
        EN(
          "Going to is followed by the base verb, not V-ing.",
          "Going to đi với động từ nguyên mẫu, không phải V-ing.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Choose: ‘She's bought the ingredients. She ___ dinner tonight.’ (cook)",
        "Chọn: ‘Cô ấy đã mua nguyên liệu. Tối nay cô ấy ___ bữa tối.’ (cook)",
      ),
      "is going to cook",
      EN(
        "The intention existed before speaking and there is present evidence of the plan.",
        "Ý định đã có trước lúc nói và hiện tại có bằng chứng của kế hoạch.",
      ),
    ),
  },
  "present-continuous-future": {
    comparisons: [
      compare(
        EN("Arrangement vs intention", "Sắp xếp cụ thể và ý định"),
        {
          label: "present continuous",
          example: "I'm meeting the client at 10 tomorrow.",
          meaning: EN("Concrete arrangement with time/people/details.", "Sắp xếp cụ thể với thời gian/người/chi tiết."),
        },
        {
          label: "going to",
          example: "I'm going to contact the client soon.",
          meaning: EN(
            "Prior intention; arrangement may be less fixed.",
            "Ý định đã có; việc sắp xếp có thể chưa cố định.",
          ),
        },
        EN(
          "Use present continuous when the future plan is already arranged, not just intended.",
          "Dùng hiện tại tiếp diễn khi kế hoạch tương lai đã được sắp xếp, không chỉ mới là ý định.",
        ),
      ),
    ],
    mistakes: [
      mistake(
        "I'm meet the dentist tomorrow.",
        "I'm meeting the dentist tomorrow.",
        EN(
          "Future arrangement uses the present continuous form be + V-ing.",
          "Kế hoạch tương lai dùng hiện tại tiếp diễn be + V-ing.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Complete: ‘We ___ the design team at 2 p.m. tomorrow.’ (meet, arranged)",
        "Hoàn thành: ‘Chúng tôi ___ nhóm thiết kế lúc 2 giờ chiều mai.’ (meet, đã sắp xếp)",
      ),
      "are meeting",
      EN(
        "A fixed personal arrangement naturally uses present continuous.",
        "Một cuộc hẹn cá nhân đã sắp xếp tự nhiên dùng hiện tại tiếp diễn.",
      ),
    ),
  },
  "present-simple-future": {
    mistakes: [
      mistake(
        "The train will leaves at 7 tomorrow. (fixed timetable)",
        "The train leaves at 7 tomorrow.",
        EN(
          "Fixed public schedules commonly use the present simple, and leaves already carries third-person agreement.",
          "Lịch công cộng cố định thường dùng hiện tại đơn, và leaves đã mang dấu hiệu ngôi ba.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Complete: ‘The workshop ___ at 9 on Monday.’ (begin, timetable)",
        "Hoàn thành: ‘Workshop ___ lúc 9 giờ thứ Hai.’ (begin, lịch cố định)",
      ),
      "begins",
      EN("A timetable or programme uses the present simple.", "Thời khóa biểu/chương trình cố định dùng hiện tại đơn."),
    ),
  },
  "future-continuous": {
    comparisons: [
      compare(
        EN("Future continuous vs will", "Tương lai tiếp diễn và will"),
        {
          label: "future continuous",
          example: "I'll be working at 8.",
          meaning: EN(
            "Activity already viewed as in progress at that future time.",
            "Hoạt động được nhìn như đang diễn ra tại mốc tương lai đó.",
          ),
        },
        {
          label: "will",
          example: "I'll work tonight.",
          meaning: EN(
            "Prediction, decision, willingness or simple future assertion.",
            "Dự đoán, quyết định, sự sẵn lòng hoặc phát biểu tương lai đơn giản.",
          ),
        },
        EN(
          "Choose future continuous when the viewpoint is inside an ongoing future activity.",
          "Chọn tương lai tiếp diễn khi góc nhìn nằm bên trong một hoạt động đang diễn ra ở tương lai.",
        ),
      ),
    ],
    mistakes: [
      mistake(
        "At 9 tomorrow, I will working.",
        "At 9 tomorrow, I will be working.",
        EN("Future continuous requires will be + V-ing.", "Tương lai tiếp diễn cần will be + V-ing."),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Complete: ‘This time next week, we ___ on the beach.’ (sit)",
        "Hoàn thành: ‘Giờ này tuần sau, chúng tôi ___ trên bãi biển.’ (sit)",
      ),
      "will be sitting",
      EN(
        "The sentence views the activity as in progress at a future time.",
        "Câu nhìn hoạt động như đang diễn ra tại một mốc tương lai.",
      ),
    ),
  },
  "future-perfect": {
    comparisons: [
      compare(
        EN("Future perfect vs future continuous", "Tương lai hoàn thành và tương lai tiếp diễn"),
        {
          label: "future perfect",
          example: "By 6, I'll have finished.",
          meaning: EN("Focus on completion before the future point.", "Tập trung vào hoàn tất trước mốc tương lai."),
        },
        {
          label: "future continuous",
          example: "At 6, I'll be working.",
          meaning: EN(
            "Focus on activity in progress at the future point.",
            "Tập trung vào hoạt động đang diễn ra tại mốc tương lai.",
          ),
        },
        EN(
          "By + deadline often invites completion; at + time often invites an in-progress viewpoint.",
          "By + hạn chót thường hướng tới hoàn tất; at + mốc thời gian thường hướng tới hoạt động đang diễn ra.",
        ),
      ),
    ],
    mistakes: [
      mistake(
        "By Friday, we will finished the project.",
        "By Friday, we will have finished the project.",
        EN("Future perfect requires will have + V3.", "Tương lai hoàn thành cần will have + V3."),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Complete: ‘By next month, she ___ the course.’ (complete)",
        "Hoàn thành: ‘Đến tháng sau, cô ấy ___ khóa học.’ (complete)",
      ),
      "will have completed",
      EN(
        "The action will be complete before the future reference point.",
        "Hành động sẽ hoàn tất trước mốc tương lai.",
      ),
    ),
  },
  "future-perfect-continuous": {
    comparisons: [
      compare(
        EN("Future perfect continuous vs future perfect", "Tương lai hoàn thành tiếp diễn và tương lai hoàn thành"),
        {
          label: "continuous",
          example: "By June, I'll have been working here for ten years.",
          meaning: EN(
            "Focus on duration/process up to the future point.",
            "Tập trung vào thời lượng/quá trình tới mốc tương lai.",
          ),
        },
        {
          label: "perfect",
          example: "By June, I'll have completed ten projects.",
          meaning: EN("Focus on completed result or quantity.", "Tập trung vào kết quả/số lượng hoàn thành."),
        },
        EN(
          "Use continuous for duration of an activity; simple perfect for result or completed quantity.",
          "Dùng continuous cho thời lượng hoạt động; perfect đơn cho kết quả hoặc số lượng hoàn tất.",
        ),
      ),
    ],
    mistakes: [
      mistake(
        "By June, I will have working here for ten years.",
        "By June, I will have been working here for ten years.",
        EN(
          "The continuous perfect sequence is will have been + V-ing.",
          "Chuỗi hoàn thành tiếp diễn là will have been + V-ing.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Complete: ‘At noon, they ___ for six hours.’ (drive)",
        "Hoàn thành: ‘Lúc trưa, họ ___ được sáu giờ.’ (drive)",
      ),
      "will have been driving",
      EN(
        "The sentence emphasizes duration accumulated up to a future point.",
        "Câu nhấn mạnh thời lượng tích lũy tới một mốc tương lai.",
      ),
    ),
  },
  "used-to": {
    quickCheck: quickCheck(
      EN(
        "Complete: ‘I ___ coffee, but now I drink it every day.’ (not/like)",
        "Hoàn thành: ‘Trước đây tôi ___ cà phê, nhưng giờ uống mỗi ngày.’ (not/like)",
      ),
      "didn't use to like",
      EN(
        "The old state was different from now; after did, use the base form use.",
        "Trạng thái quá khứ khác hiện tại; sau did dùng dạng nguyên mẫu use.",
      ),
    ),
  },
  "would-past-habit": {
    comparisons: [
      compare(
        EN("Would vs used to", "Would và used to"),
        {
          label: "would",
          example: "Every summer, we'd swim in the river.",
          meaning: EN(
            "Repeated past actions after a past frame is established.",
            "Hành động quá khứ lặp lại sau khi bối cảnh quá khứ đã rõ.",
          ),
        },
        {
          label: "used to",
          example: "We used to live near the river.",
          meaning: EN(
            "Past habits or states that are no longer true.",
            "Thói quen hoặc trạng thái quá khứ không còn đúng.",
          ),
        },
        EN(
          "Would works well for repeated actions, but used to also handles past states such as live, know or be.",
          "Would phù hợp với hành động lặp lại, còn used to dùng được cả trạng thái quá khứ như live, know, be.",
        ),
      ),
    ],
    mistakes: [
      mistake(
        "When I was young, I would be shy. (past state)",
        "When I was young, I used to be shy.",
        EN(
          "For a past state rather than a repeated action, used to is normally the safer choice.",
          "Với trạng thái quá khứ thay vì hành động lặp lại, used to thường là lựa chọn phù hợp hơn.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Choose: ‘When we lived there, we ___ walk to the market every Sunday.’",
        "Chọn: ‘Khi sống ở đó, Chủ nhật nào chúng tôi cũng ___ đi bộ ra chợ.’",
      ),
      "would",
      EN(
        "The past frame is established and walk is a repeated action.",
        "Bối cảnh quá khứ đã rõ và walk là hành động lặp lại.",
      ),
    ),
  },
  "zero-conditional": {
    mistakes: [
      mistake(
        "If you heat ice, it will melt. (general scientific truth)",
        "If you heat ice, it melts.",
        EN(
          "For a general truth rather than one future event, use present simple in both clauses.",
          "Với sự thật chung thay vì một sự kiện tương lai cụ thể, dùng hiện tại đơn ở cả hai mệnh đề.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Complete: ‘If water ___ below 0°C, it freezes.’ (cool)",
        "Hoàn thành: ‘Nếu nước ___ dưới 0°C, nó đóng băng.’ (cool)",
      ),
      "cools",
      EN("A general rule uses present simple in both clauses.", "Quy luật chung dùng hiện tại đơn ở cả hai mệnh đề."),
    ),
  },
  "first-conditional": {
    quickCheck: quickCheck(
      EN(
        "Complete: ‘If the test ___, we'll deploy tonight.’ (pass)",
        "Hoàn thành: ‘Nếu bài test ___, tối nay chúng ta sẽ deploy.’ (pass)",
      ),
      "passes",
      EN(
        "A realistic future condition uses present simple in the if-clause.",
        "Điều kiện tương lai thực tế dùng hiện tại đơn trong mệnh đề if.",
      ),
    ),
  },
  "second-conditional": {
    mistakes: [
      mistake(
        "If I would have more time, I would study more.",
        "If I had more time, I would study more.",
        EN(
          "The standard second conditional uses past simple in the if-clause, not would.",
          "Second conditional chuẩn dùng quá khứ đơn trong mệnh đề if, không dùng would.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN("Complete: ‘If I ___ you, I'd wait.’ (be)", "Hoàn thành: ‘Nếu tôi ___ bạn, tôi sẽ đợi.’ (be)"),
      "were",
      EN(
        "Were is the traditional form in hypothetical if I were you.",
        "Were là dạng truyền thống trong cấu trúc giả định if I were you.",
      ),
    ),
  },
  "mixed-conditionals": {
    comparisons: [
      compare(
        EN(
          "Past condition → present result vs present condition → past result",
          "Điều kiện quá khứ → kết quả hiện tại và điều kiện hiện tại → kết quả quá khứ",
        ),
        {
          label: "past → now",
          example: "If I'd taken that job, I'd live in Tokyo now.",
          meaning: EN(
            "A past choice explains a present situation.",
            "Lựa chọn quá khứ giải thích tình huống hiện tại.",
          ),
        },
        {
          label: "now → past",
          example: "If I were more organized, I wouldn't have missed it.",
          meaning: EN(
            "A continuing present trait explains a past result.",
            "Đặc điểm hiện tại kéo dài giải thích kết quả quá khứ.",
          ),
        },
        EN(
          "Choose each clause's form from its own time reference; do not force both halves into the same conditional type.",
          "Chọn dạng từng mệnh đề theo mốc thời gian riêng; không ép hai vế vào cùng một loại điều kiện.",
        ),
      ),
    ],
    mistakes: [
      mistake(
        "If I had taken that job, I would have lived in Tokyo now.",
        "If I had taken that job, I would live in Tokyo now.",
        EN(
          "Now signals a present result, so use would + V1 in the result clause.",
          "Now chỉ kết quả hiện tại nên dùng would + V1 ở mệnh đề kết quả.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Complete: ‘If she had saved more, she ___ less worried now.’ (be)",
        "Hoàn thành: ‘Nếu cô ấy đã tiết kiệm nhiều hơn, giờ cô ấy ___ bớt lo hơn.’ (be)",
      ),
      "would be",
      EN(
        "A past unreal condition leads to a present unreal result.",
        "Điều kiện quá khứ không có thật dẫn tới kết quả hiện tại giả định.",
      ),
    ),
  },
  "conditional-alternatives": {
    comparisons: [
      compare(
        EN("Unless vs if not", "Unless và if not"),
        {
          label: "unless",
          example: "We won't leave unless it stops raining.",
          meaning: EN("Means if it does not stop raining.", "Nghĩa là nếu trời không ngừng mưa."),
        },
        {
          label: "if not",
          example: "We won't leave if it doesn't stop raining.",
          meaning: EN("Makes the negative condition explicit.", "Nêu điều kiện phủ định tường minh."),
        },
        EN(
          "Unless already carries the negative condition, so avoid adding another not unless the meaning truly requires it.",
          "Unless đã mang điều kiện phủ định nên tránh thêm not trừ khi nghĩa thực sự yêu cầu.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Rewrite with unless: ‘If you don't save the file, you'll lose your changes.’",
        "Viết lại với unless: ‘If you don't save the file, you'll lose your changes.’",
      ),
      "Unless you save the file, you'll lose your changes.",
      EN("Unless replaces if ... not with a positive clause.", "Unless thay if ... not bằng một mệnh đề khẳng định."),
    ),
  },
  "would-rather-time": {
    uses: [
      use(
        EN("Preference and overdue desired change", "Sở thích và thay đổi đáng lẽ nên xảy ra"),
        EN(
          "Use would rather for preference; when another subject follows it, use a past form for the desired present/future action. It's time + past says the action should happen now.",
          "Dùng would rather cho sở thích; khi có chủ ngữ khác theo sau, dùng dạng quá khứ cho hành động hiện tại/tương lai mong muốn. It's time + past nói hành động nên xảy ra ngay.",
        ),
        "I'd rather you didn't call so late. / It's time we left.",
      ),
    ],
    comparisons: [
      compare(
        EN("Would rather + V1 vs would rather + person + past", "Would rather + V1 và would rather + người + quá khứ"),
        {
          label: "same subject",
          example: "I'd rather stay home.",
          meaning: EN("I am the person who stays.", "Tôi là người ở nhà."),
        },
        {
          label: "different subject",
          example: "I'd rather you stayed home.",
          meaning: EN("I prefer a different person's action.", "Tôi muốn một người khác thực hiện hành động."),
        },
        EN("A change of subject changes the complement pattern.", "Đổi chủ ngữ làm đổi mẫu bổ ngữ."),
      ),
    ],
    quickCheck: quickCheck(
      EN("Complete: ‘I'd rather you ___ tomorrow.’ (come)", "Hoàn thành: ‘Tôi muốn bạn ___ vào ngày mai hơn.’ (come)"),
      "came",
      EN(
        "With a different subject after would rather, use a past form for present/future preference.",
        "Khi chủ ngữ sau would rather khác chủ ngữ chính, dùng dạng quá khứ cho sở thích hiện tại/tương lai.",
      ),
    ),
  },
  "inverted-conditionals": {
    uses: [
      use(
        EN("Formal compression", "Cô đọng trang trọng"),
        EN(
          "Use inverted conditionals mainly in formal writing and speech when you want a concise, marked alternative to if.",
          "Dùng câu điều kiện đảo chủ yếu trong văn viết/nói trang trọng khi muốn một lựa chọn cô đọng, đánh dấu thay cho if.",
        ),
        "Had we known earlier, we would have changed course.",
      ),
    ],
    comparisons: [
      compare(
        EN("If-clause vs inversion", "Mệnh đề if và đảo ngữ"),
        {
          label: "if",
          example: "If you should need help, call us.",
          meaning: EN("Neutral explicit conditional marker.", "Dấu điều kiện tường minh, trung tính."),
        },
        {
          label: "inverted",
          example: "Should you need help, call us.",
          meaning: EN("More formal and compact.", "Trang trọng và cô đọng hơn."),
        },
        EN(
          "The meaning stays conditional; inversion changes form and register.",
          "Nghĩa vẫn là điều kiện; đảo ngữ thay đổi hình thức và register.",
        ),
      ),
    ],
    mistakes: [
      mistake(
        "Had I knew, I would have called.",
        "Had I known, I would have called.",
        EN(
          "Had-inversion uses the past participle V3, exactly like past perfect.",
          "Đảo với had dùng past participle V3, giống quá khứ hoàn thành.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN("Rewrite formally: ‘If I were you, I would wait.’", "Viết lại trang trọng: ‘If I were you, I would wait.’"),
      "Were I you, I would wait.",
      EN("Were can move before the subject and if is omitted.", "Were có thể đưa lên trước chủ ngữ và bỏ if."),
    ),
  },
  "passive-basics": {
    comparisons: [
      compare(
        EN("Active vs passive focus", "Trọng tâm chủ động và bị động"),
        {
          label: "active",
          example: "The company released the update.",
          meaning: EN(
            "Focus naturally starts with the doer/company.",
            "Trọng tâm tự nhiên bắt đầu ở người thực hiện/company.",
          ),
        },
        {
          label: "passive",
          example: "The update was released yesterday.",
          meaning: EN(
            "Focus starts with the receiver/result; agent may be omitted.",
            "Trọng tâm bắt đầu ở đối tượng/kết quả; tác nhân có thể lược.",
          ),
        },
        EN(
          "Choose voice from information focus, not from a rule that passive is more formal or better.",
          "Chọn thể theo trọng tâm thông tin, không theo quan niệm bị động luôn trang trọng hay tốt hơn.",
        ),
      ),
    ],
  },
  "passive-tenses": {
    uses: [
      use(
        EN("Preserve tense, change voice", "Giữ thì, đổi thể"),
        EN(
          "When changing active to passive, keep the original time/aspect on be while the lexical verb becomes V3.",
          "Khi đổi chủ động sang bị động, giữ thời gian/thể trên be còn động từ từ vựng chuyển thành V3.",
        ),
        "They have tested it. → It has been tested.",
      ),
    ],
    comparisons: [
      compare(
        EN("Active perfect vs passive perfect", "Hoàn thành chủ động và bị động"),
        {
          label: "active",
          example: "They have fixed the bug.",
          meaning: EN("Agent is subject; have + V3.", "Tác nhân là chủ ngữ; have + V3."),
        },
        {
          label: "passive",
          example: "The bug has been fixed.",
          meaning: EN("Receiver is subject; have been + V3.", "Đối tượng nhận tác động là chủ ngữ; have been + V3."),
        },
        EN(
          "Passive adds the correct form of be inside the original tense/aspect frame.",
          "Bị động thêm dạng be phù hợp vào bên trong khung thì/thể ban đầu.",
        ),
      ),
    ],
    mistakes: [
      mistake(
        "The data has checked.",
        "The data has been checked.",
        EN(
          "Present perfect passive requires have/has been + V3.",
          "Hiện tại hoàn thành bị động cần have/has been + V3.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Make passive: ‘They will announce the result tomorrow.’",
        "Đổi sang bị động: ‘They will announce the result tomorrow.’",
      ),
      "The result will be announced tomorrow.",
      EN("Future passive uses will be + V3.", "Bị động tương lai dùng will be + V3."),
    ),
  },
  "have-get-done": {
    comparisons: [
      compare(
        EN("Do it yourself vs arrange the service", "Tự làm và sắp xếp dịch vụ"),
        {
          label: "ordinary active",
          example: "I repaired my phone.",
          meaning: EN("I personally did the repair.", "Tôi trực tiếp sửa điện thoại."),
        },
        {
          label: "causative",
          example: "I had my phone repaired.",
          meaning: EN("I arranged for someone else to repair it.", "Tôi sắp xếp để người khác sửa điện thoại."),
        },
        EN(
          "Use have/get something done when the subject arranges or experiences the action rather than performs it.",
          "Dùng have/get something done khi chủ ngữ sắp xếp hoặc trải qua hành động chứ không trực tiếp thực hiện.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "You paid a technician to replace the screen. Say it with have/get something done.",
        "Bạn trả tiền cho kỹ thuật viên thay màn hình. Hãy dùng have/get something done.",
      ),
      "I had/got the screen replaced.",
      EN(
        "The subject arranges the service; screen receives the action.",
        "Chủ ngữ sắp xếp dịch vụ; screen nhận hành động.",
      ),
    ),
  },
  "causative-verbs": {
    uses: [
      use(
        EN("Choose the relationship", "Chọn quan hệ giữa người gây ra và người thực hiện"),
        EN(
          "Make expresses force/strong causation, let permission, have arrangement/instruction and get persuasion/result.",
          "Make diễn tả ép/buộc mạnh, let cho phép, have sắp xếp/chỉ thị và get thuyết phục/đạt kết quả.",
        ),
        "She made me stay. / She let me leave. / She got me to help.",
      ),
    ],
    mistakes: [
      mistake(
        "They made us to wait.",
        "They made us wait.",
        EN(
          "Active make + person takes a bare infinitive, not to + infinitive.",
          "Make + người ở chủ động đi với bare infinitive, không dùng to.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Complete: ‘We finally got him ___ the proposal.’ (sign)",
        "Hoàn thành: ‘Cuối cùng chúng tôi đã thuyết phục anh ấy ___ đề xuất.’ (sign)",
      ),
      "to sign",
      EN("Get + person uses to + V1.", "Get + người dùng to + V1."),
    ),
  },
  "reported-statements": {
    comparisons: [
      compare(
        EN("Say vs tell", "Say và tell"),
        {
          label: "say",
          example: "She said (that) she was tired.",
          meaning: EN(
            "No direct person object before the clause.",
            "Không có tân ngữ chỉ người trực tiếp trước mệnh đề.",
          ),
        },
        {
          label: "tell",
          example: "She told me (that) she was tired.",
          meaning: EN("Normally requires a person object.", "Thường cần tân ngữ chỉ người."),
        },
        EN(
          "Choose say for the message alone; tell when you include the recipient as an object.",
          "Chọn say khi chỉ nêu thông điệp; tell khi có người nhận làm tân ngữ.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Report: ‘I can't come tomorrow,’ Maya said to me.",
        "Tường thuật: ‘I can't come tomorrow,’ Maya nói với tôi.",
      ),
      "Maya told me that she couldn't come the next day.",
      EN(
        "Tell takes the recipient; viewpoint change can shift can → could and tomorrow → the next day.",
        "Tell nhận người nghe; đổi góc nhìn có thể làm can → could và tomorrow → the next day.",
      ),
    ),
  },
  "reported-questions": {
    uses: [
      use(
        EN(
          "Report the information request, not the original word order",
          "Tường thuật yêu cầu thông tin, không giữ trật tự câu hỏi gốc",
        ),
        EN(
          "Use a wh-word for information questions and if/whether for yes/no questions, then switch the embedded clause to statement order.",
          "Dùng wh-word cho câu hỏi thông tin và if/whether cho câu hỏi yes/no, sau đó chuyển mệnh đề nhúng sang trật tự câu trần thuật.",
        ),
        "‘Did it work?’ → She asked whether it had worked.",
      ),
    ],
    comparisons: [
      compare(
        EN("Direct vs reported question", "Câu hỏi trực tiếp và tường thuật"),
        {
          label: "direct",
          example: "Where do you live?",
          meaning: EN("Question word order and question mark.", "Trật tự câu hỏi và dấu hỏi."),
        },
        {
          label: "reported",
          example: "She asked where I lived.",
          meaning: EN("Embedded statement order.", "Trật tự câu trần thuật trong mệnh đề nhúng."),
        },
        EN(
          "The reporting verb carries the questioning function; the embedded clause no longer needs inversion.",
          "Động từ tường thuật mang chức năng hỏi; mệnh đề nhúng không cần đảo ngữ nữa.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN("Report: ‘Are you ready?’", "Tường thuật: ‘Are you ready?’"),
      "She/He asked if/whether I was ready.",
      EN(
        "Yes/no questions use if/whether plus statement word order.",
        "Câu hỏi yes/no dùng if/whether cộng trật tự câu trần thuật.",
      ),
    ),
  },
  "reported-commands": {
    uses: [
      use(
        EN("Encode the requested action as an infinitive", "Biến hành động được yêu cầu thành infinitive"),
        EN(
          "Tell is natural for commands/instructions; ask is natural for requests. Both take a person object before the infinitive.",
          "Tell tự nhiên với mệnh lệnh/hướng dẫn; ask tự nhiên với yêu cầu. Cả hai nhận tân ngữ chỉ người trước infinitive.",
        ),
        "‘Please wait.’ → She asked us to wait.",
      ),
    ],
    comparisons: [
      compare(
        EN("Tell vs ask", "Tell và ask"),
        {
          label: "tell",
          example: "She told me to sit down.",
          meaning: EN("Instruction/command.", "Chỉ thị/mệnh lệnh."),
        },
        { label: "ask", example: "She asked me to wait.", meaning: EN("Request.", "Yêu cầu lịch sự hơn.") },
        EN(
          "Both use person + to-infinitive; the reporting verb carries the interpersonal force.",
          "Cả hai dùng người + to-infinitive; động từ tường thuật thể hiện sắc thái quan hệ.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN("Report: ‘Don't open the door,’ she said to me.", "Tường thuật: ‘Đừng mở cửa,’ cô ấy nói với tôi."),
      "She told me not to open the door.",
      EN(
        "Negative reported commands use tell/ask + person + not to + V1.",
        "Mệnh lệnh tường thuật phủ định dùng tell/ask + người + not to + V1.",
      ),
    ),
  },
  backshift: {
    uses: [
      use(
        EN("Choose viewpoint rather than shift mechanically", "Chọn góc nhìn thay vì lùi thì máy móc"),
        EN(
          "Backshift is common when a past reporting verb creates distance from an earlier statement, but current facts and deliberately immediate reporting can keep the original tense.",
          "Backshift phổ biến khi động từ tường thuật quá khứ tạo khoảng cách với phát biểu trước, nhưng sự thật vẫn đúng hoặc cách tường thuật cố ý gần có thể giữ thì gốc.",
        ),
        "The teacher said water boils at 100°C.",
      ),
    ],
    comparisons: [
      compare(
        EN("Backshift vs no backshift", "Backshift và không backshift"),
        {
          label: "backshift",
          example: "She said she was tired.",
          meaning: EN(
            "Past viewpoint toward a state at the time of speaking.",
            "Góc nhìn quá khứ về trạng thái ở thời điểm phát biểu.",
          ),
        },
        {
          label: "no shift",
          example: "She said the Earth orbits the Sun.",
          meaning: EN("Information remains generally true.", "Thông tin vẫn là sự thật chung."),
        },
        EN(
          "Current truth, relevance and speaker viewpoint determine whether backshift is useful.",
          "Sự thật hiện tại, mức liên quan và góc nhìn người nói quyết định backshift có cần thiết không.",
        ),
      ),
    ],
    mistakes: [
      mistake(
        "She said she will call me the next day. (past reporting viewpoint)",
        "She said she would call me the next day.",
        EN(
          "In ordinary backshift after past said, will typically becomes would.",
          "Trong backshift thông thường sau said ở quá khứ, will thường chuyển thành would.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN("Backshift: ‘I have finished,’ he said.", "Backshift: ‘I have finished,’ anh ấy nói."),
      "He said that he had finished.",
      EN(
        "Present perfect commonly shifts to past perfect after a past reporting verb.",
        "Hiện tại hoàn thành thường lùi thành quá khứ hoàn thành sau động từ tường thuật quá khứ.",
      ),
    ),
  },
  "can-could": {
    comparisons: [
      compare(
        EN("Can vs could in requests", "Can và could trong lời yêu cầu"),
        {
          label: "can",
          example: "Can you help me?",
          meaning: EN("Normal direct request.", "Yêu cầu trực tiếp bình thường."),
        },
        {
          label: "could",
          example: "Could you help me?",
          meaning: EN(
            "Adds polite distance; not necessarily past time.",
            "Thêm khoảng cách lịch sự; không nhất thiết là quá khứ.",
          ),
        },
        EN(
          "Could can mark past ability, hypothetical distance or politeness; context determines which meaning is active.",
          "Could có thể chỉ khả năng quá khứ, khoảng cách giả định hoặc lịch sự; ngữ cảnh quyết định nghĩa đang hoạt động.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN("Make the request more polite: ‘Can you send the file?’", "Làm yêu cầu lịch sự hơn: ‘Can you send the file?’"),
      "Could you send the file?",
      EN("Could commonly adds polite distance in requests.", "Could thường thêm sắc thái lịch sự trong lời yêu cầu."),
    ),
  },
  "may-might": {
    uses: [
      use(
        EN("Calibrate possibility and permission", "Điều chỉnh khả năng và xin phép"),
        EN(
          "Use may/might for uncertain possibility; may also appears in formal permission. Might often sounds more tentative, though the difference is contextual.",
          "Dùng may/might cho khả năng chưa chắc; may còn dùng trong xin phép trang trọng. Might thường dè dặt hơn, dù khác biệt phụ thuộc ngữ cảnh.",
        ),
        "We might finish today. / May I come in?",
      ),
    ],
    mistakes: [
      mistake(
        "It may rains later.",
        "It may rain later.",
        EN("Core modals take the bare infinitive V1.", "Modal cốt lõi đi với bare infinitive V1."),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Choose a tentative possibility: ‘It ___ rain tonight.’",
        "Chọn cách nói khả năng dè dặt: ‘Tối nay trời ___ mưa.’",
      ),
      "might",
      EN(
        "Might is a natural choice for a tentative possibility.",
        "Might là lựa chọn tự nhiên cho khả năng mang tính dè dặt.",
      ),
    ),
  },
  "must-have-to": {
    uses: [
      use(
        EN("Separate obligation from deduction", "Tách nghĩa vụ khỏi suy luận"),
        EN(
          "Must can express strong obligation or a strong logical conclusion; have to mainly expresses external/practical necessity.",
          "Must có thể diễn tả nghĩa vụ mạnh hoặc suy luận logic chắc; have to chủ yếu diễn tả sự cần thiết bên ngoài/thực tế.",
        ),
        "You must submit the form. / She must be at work already.",
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Choose: ‘It's optional; you ___ attend.’ (mustn't / don't have to)",
        "Chọn: ‘Không bắt buộc; bạn ___ tham dự.’ (mustn't / don't have to)",
      ),
      "don't have to",
      EN(
        "Don't have to means no necessity; mustn't means prohibition.",
        "Don't have to nghĩa là không cần thiết; mustn't nghĩa là bị cấm.",
      ),
    ),
  },
  "should-ought-to": {
    comparisons: [
      compare(
        EN("Should vs must", "Should và must"),
        {
          label: "should",
          example: "You should rest.",
          meaning: EN("Advice/recommendation.", "Lời khuyên/khuyến nghị."),
        },
        {
          label: "must",
          example: "You must wear a helmet.",
          meaning: EN("Strong obligation/requirement.", "Nghĩa vụ/yêu cầu mạnh."),
        },
        EN("Should normally leaves more choice than must.", "Should thường để lại nhiều lựa chọn hơn must."),
      ),
    ],
    mistakes: [
      mistake(
        "You should to rest.",
        "You should rest.",
        EN("Should is a modal and takes the bare infinitive.", "Should là modal và đi với bare infinitive."),
      ),
    ],
    quickCheck: quickCheck(
      EN("Give advice: ‘You look exhausted.’", "Đưa lời khuyên: ‘Bạn trông kiệt sức.’"),
      "You should get some rest.",
      EN("Should is the standard modal for practical advice.", "Should là modal phổ biến cho lời khuyên thực tế."),
    ),
  },
  "modal-deduction": {
    mistakes: [
      mistake(
        "The lights are off. She mustn't be home. (logical impossibility)",
        "The lights are off. She can't be home. / She may not be home.",
        EN(
          "Mustn't usually means prohibition; can't expresses a strong negative deduction.",
          "Mustn't thường nghĩa là cấm; can't diễn tả suy luận phủ định mạnh.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "You hear music from his office. Make a strong deduction: ‘He ___.’",
        "Bạn nghe nhạc từ văn phòng anh ấy. Hãy suy luận chắc: ‘Anh ấy ___.’",
      ),
      "must be there / must be in his office",
      EN(
        "Present evidence supports a strong positive deduction with must.",
        "Bằng chứng hiện tại hỗ trợ suy luận dương mạnh với must.",
      ),
    ),
  },
  "modal-perfects": {
    uses: [
      use(
        EN("Evaluate a completed past possibility from now", "Đánh giá khả năng quá khứ đã hoàn tất từ hiện tại"),
        EN(
          "The modal expresses certainty, possibility, criticism or regret now; have + V3 places the event in the past.",
          "Modal diễn tả mức chắc chắn, khả năng, phê bình hoặc hối tiếc ở hiện tại; have + V3 đặt sự kiện vào quá khứ.",
        ),
        "She must have left already. / I should have called.",
      ),
    ],
    comparisons: [
      compare(
        EN("Must have vs might have", "Must have và might have"),
        {
          label: "must have",
          example: "She must have forgotten.",
          meaning: EN("Strong past deduction.", "Suy luận quá khứ rất chắc."),
        },
        {
          label: "might have",
          example: "She might have forgotten.",
          meaning: EN("Possible but uncertain past explanation.", "Giải thích quá khứ có thể nhưng chưa chắc."),
        },
        EN(
          "The modal controls confidence; have + V3 keeps the deduction about a past event.",
          "Modal quyết định mức chắc chắn; have + V3 giữ suy luận về sự kiện quá khứ.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN("You regret not calling. Complete: ‘I ___ you.’", "Bạn hối tiếc vì không gọi. Hoàn thành: ‘Tôi ___ bạn.’"),
      "should have called",
      EN(
        "Should have + V3 expresses criticism/regret about a past action not taken.",
        "Should have + V3 diễn tả phê bình/hối tiếc về hành động quá khứ không thực hiện.",
      ),
    ),
  },
  "to-infinitive": {
    comparisons: [
      compare(
        EN("Purpose infinitive vs for + noun", "To-infinitive chỉ mục đích và for + danh từ"),
        {
          label: "to + V1",
          example: "I called to ask a question.",
          meaning: EN("Purpose of an action.", "Mục đích của hành động."),
        },
        {
          label: "for + noun",
          example: "I called for information.",
          meaning: EN("Noun expressing the desired thing/purpose.", "Danh từ diễn tả thứ/mục đích cần."),
        },
        EN(
          "Use to + verb for an action-purpose; use for before a noun phrase.",
          "Dùng to + động từ cho mục đích là hành động; dùng for trước cụm danh từ.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN("Complete: ‘We agreed ___ until Friday.’ (wait)", "Hoàn thành: ‘Chúng tôi đồng ý ___ tới thứ Sáu.’ (wait)"),
      "to wait",
      EN("Agree selects a to-infinitive complement.", "Agree đi với bổ ngữ to-infinitive."),
    ),
  },
  gerunds: {
    comparisons: [
      compare(
        EN("Gerund after preposition vs to-infinitive", "Gerund sau giới từ và to-infinitive"),
        {
          label: "preposition + -ing",
          example: "She's interested in learning.",
          meaning: EN(
            "A preposition requires an -ing clause when followed by a verb.",
            "Giới từ yêu cầu mệnh đề -ing khi theo sau là động từ.",
          ),
        },
        {
          label: "verb + to",
          example: "She wants to learn.",
          meaning: EN("Some lexical verbs select to-infinitive instead.", "Một số động từ từ vựng chọn to-infinitive."),
        },
        EN(
          "Choose by the governing pattern: prepositions reliably take -ing; lexical verbs must be learned with their complement.",
          "Chọn theo cấu trúc chi phối: giới từ luôn đi với -ing; động từ từ vựng cần học kèm bổ ngữ.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN("Complete: ‘She avoided ___ about the problem.’ (talk)", "Hoàn thành: ‘Cô ấy tránh ___ về vấn đề.’ (talk)"),
      "talking",
      EN("Avoid selects a gerund complement.", "Avoid đi với gerund."),
    ),
  },
  "verb-patterns": {
    uses: [
      use(
        EN("Learn verb + complement as one lexical unit", "Học động từ + bổ ngữ như một đơn vị từ vựng"),
        EN(
          "The grammar is partly lexical: record examples such as decide to do, avoid doing, remember doing/to do instead of memorizing only abstract categories.",
          "Ngữ pháp phần nào phụ thuộc từng từ: hãy học ví dụ như decide to do, avoid doing, remember doing/to do thay vì chỉ học nhóm trừu tượng.",
        ),
        "I remembered locking the door. / I remembered to lock the door.",
      ),
    ],
    mistakes: [
      mistake(
        "She suggested to wait.",
        "She suggested waiting. / She suggested that we wait.",
        EN(
          "Suggest does not normally select a simple to-infinitive complement.",
          "Suggest thường không chọn bổ ngữ to-infinitive đơn giản.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Choose meaning: ‘I stopped ___.’ (smoke) = I ended the habit.",
        "Chọn dạng: ‘Tôi đã dừng ___.’ (smoke) = tôi chấm dứt thói quen.",
      ),
      "smoking",
      EN(
        "Stop + V-ing means end the activity; stop + to V means pause another activity in order to do it.",
        "Stop + V-ing nghĩa là chấm dứt hoạt động; stop + to V nghĩa là dừng hoạt động khác để làm việc đó.",
      ),
    ),
  },
  "bare-infinitive": {
    uses: [
      use(
        EN("Recognize environments that remove to", "Nhận diện môi trường bỏ to"),
        EN(
          "Core modals always take V1; make/let and some perception patterns also use a bare infinitive in active constructions.",
          "Modal cốt lõi luôn đi với V1; make/let và một số mẫu giác quan cũng dùng bare infinitive trong câu chủ động.",
        ),
        "They let us leave early.",
      ),
    ],
    comparisons: [
      compare(
        EN("Bare infinitive vs to-infinitive after get", "Bare infinitive và to-infinitive sau get"),
        {
          label: "make",
          example: "They made us wait.",
          meaning: EN("Bare infinitive after active make.", "Bare infinitive sau make chủ động."),
        },
        {
          label: "get",
          example: "They got us to wait.",
          meaning: EN("Get + person takes to-infinitive.", "Get + người đi với to-infinitive."),
        },
        EN(
          "Causative verbs select different complement patterns; learn the whole construction.",
          "Causative verb chọn mẫu bổ ngữ khác nhau; hãy học cả cấu trúc.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN("Complete: ‘You must ___ now.’ (leave)", "Hoàn thành: ‘Bạn phải ___ ngay.’ (leave)"),
      "leave",
      EN("A core modal takes the bare infinitive V1.", "Modal cốt lõi đi với bare infinitive V1."),
    ),
  },
  "be-do-have": {
    comparisons: [
      compare(
        EN("Auxiliary vs lexical use", "Dùng như trợ động từ và động từ từ vựng"),
        {
          label: "auxiliary",
          example: "She has finished.",
          meaning: EN(
            "Has helps build perfect aspect; finished carries lexical meaning.",
            "Has giúp tạo thể hoàn thành; finished mang nghĩa từ vựng.",
          ),
        },
        {
          label: "lexical",
          example: "She has a car.",
          meaning: EN("Has itself means possess.", "Has tự mang nghĩa sở hữu."),
        },
        EN(
          "Be, do and have can be grammatical auxiliaries or ordinary lexical verbs depending on the construction.",
          "Be, do và have có thể là trợ động từ ngữ pháp hoặc động từ từ vựng tùy cấu trúc.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN("Which auxiliary makes the question from ‘She likes it’?", "Trợ động từ nào tạo câu hỏi từ ‘She likes it’?"),
      "does → Does she like it?",
      EN(
        "Present simple without another auxiliary uses do-support.",
        "Hiện tại đơn không có trợ động từ khác dùng do-support.",
      ),
    ),
  },
  "will-would-modal": {
    comparisons: [
      compare(
        EN("Will vs would", "Will và would"),
        {
          label: "will",
          example: "Will you help me?",
          meaning: EN(
            "Direct willingness/request or future prediction.",
            "Sự sẵn lòng/yêu cầu trực tiếp hoặc dự đoán tương lai.",
          ),
        },
        {
          label: "would",
          example: "Would you help me?",
          meaning: EN(
            "Adds politeness, distance or hypothetical meaning.",
            "Thêm lịch sự, khoảng cách hoặc nghĩa giả định.",
          ),
        },
        EN(
          "Would often moves the meaning away from direct present reality—through politeness, hypothesis or past viewpoint.",
          "Would thường làm nghĩa xa hiện thực trực tiếp hơn—qua lịch sự, giả định hoặc góc nhìn quá khứ.",
        ),
      ),
    ],
    mistakes: [
      mistake(
        "If I had time, I will travel more.",
        "If I had time, I would travel more.",
        EN("A second-conditional result uses would + V1.", "Kết quả second conditional dùng would + V1."),
      ),
    ],
    quickCheck: quickCheck(
      EN("Make more polite: ‘Will you open the window?’", "Làm lịch sự hơn: ‘Will you open the window?’"),
      "Would you open the window?",
      EN(
        "Would adds interpersonal distance and commonly softens a request.",
        "Would thêm khoảng cách giao tiếp và thường làm lời yêu cầu mềm hơn.",
      ),
    ),
  },
  "need-dare": {
    uses: [
      use(
        EN("Distinguish lexical and modal-like grammar", "Phân biệt ngữ pháp từ vựng và gần-modal"),
        EN(
          "Lexical need uses do-support and to-infinitive; modal-like needn't uses no do and a bare infinitive. Dare has similar but less common variation.",
          "Need từ vựng dùng do-support và to-infinitive; needn't gần-modal không dùng do và đi với bare infinitive. Dare có biến thể tương tự nhưng ít phổ biến hơn.",
        ),
        "You don't need to wait. / You needn't wait.",
      ),
    ],
    mistakes: [
      mistake(
        "You needn't to wait.",
        "You needn't wait.",
        EN(
          "Modal-like needn't takes the bare infinitive without to.",
          "Needn't dạng gần-modal đi với bare infinitive không có to.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Rewrite with modal-like need: ‘You don't need to bring anything.’",
        "Viết lại với need gần-modal: ‘Bạn không cần mang gì cả.’",
      ),
      "You needn't bring anything.",
      EN("Needn't directly takes V1.", "Needn't trực tiếp đi với V1."),
    ),
  },
  "present-participles": {
    comparisons: [
      compare(
        EN("Present participle vs gerund", "Present participle và gerund"),
        {
          label: "participle",
          example: "the woman standing by the door",
          meaning: EN("Modifies a noun / reduces an active clause.", "Bổ nghĩa danh từ / rút gọn mệnh đề chủ động."),
        },
        {
          label: "gerund",
          example: "Swimming is good exercise.",
          meaning: EN("The -ing clause functions in a noun position.", "Mệnh đề -ing hoạt động ở vị trí danh từ."),
        },
        EN(
          "The form is identical; grammatical function distinguishes participle from gerund.",
          "Hình thức giống nhau; chức năng ngữ pháp phân biệt participle và gerund.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Reduce: ‘The people who are waiting outside can enter.’",
        "Rút gọn: ‘The people who are waiting outside can enter.’",
      ),
      "The people waiting outside can enter.",
      EN(
        "Active relative meaning reduces to a V-ing participle phrase.",
        "Nghĩa quan hệ chủ động rút gọn thành cụm participle V-ing.",
      ),
    ),
  },
  "past-participles": {
    uses: [
      use(
        EN("Recognize passive/completed relation", "Nhận diện quan hệ bị động/hoàn tất"),
        EN(
          "As a modifier, V3 often means the noun receives or has undergone the action; in perfect constructions it combines with have to mark prior completion/relevance.",
          "Ở vai trò bổ nghĩa, V3 thường nghĩa danh từ nhận/đã trải qua hành động; trong cấu trúc hoàn thành nó kết hợp với have để đánh dấu sự hoàn tất/liên quan trước đó.",
        ),
        "the data collected yesterday / has collected data",
      ),
    ],
    mistakes: [
      mistake(
        "the data collecting yesterday (data received the action)",
        "the data collected yesterday",
        EN(
          "Use V3 when the noun receives the action in a reduced passive relation.",
          "Dùng V3 khi danh từ nhận hành động trong quan hệ bị động rút gọn.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Choose: ‘the documents ___ this morning’ (sending / sent)",
        "Chọn: ‘the documents ___ this morning’ (sending / sent)",
      ),
      "sent",
      EN(
        "Documents receive the action send, so use the past participle.",
        "Documents nhận hành động send nên dùng past participle.",
      ),
    ),
  },
  "perfect-infinitive-gerund": {
    comparisons: [
      compare(
        EN("Simple vs perfect non-finite form", "Dạng non-finite đơn và hoàn thành"),
        {
          label: "simple",
          example: "She seems to be tired.",
          meaning: EN(
            "State is simultaneous/current relative to seems.",
            "Trạng thái đồng thời/hiện tại so với seems.",
          ),
        },
        {
          label: "perfect",
          example: "She seems to have forgotten.",
          meaning: EN(
            "Forgetting happened earlier than the current judgment.",
            "Việc quên xảy ra trước đánh giá hiện tại.",
          ),
        },
        EN(
          "Perfect non-finite forms explicitly move the embedded event earlier than the governing time.",
          "Dạng non-finite hoàn thành đưa sự kiện nhúng về trước thời gian của động từ chi phối.",
        ),
      ),
    ],
    mistakes: [
      mistake(
        "She seems to forgot.",
        "She seems to have forgotten.",
        EN(
          "To express an earlier event after seems, use to have + V3.",
          "Để diễn tả sự kiện xảy ra trước sau seems, dùng to have + V3.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Complete: ‘He denied ___ the message.’ (delete, earlier action)",
        "Hoàn thành: ‘Anh ấy phủ nhận đã ___ tin nhắn.’ (delete, hành động xảy ra trước)",
      ),
      "having deleted",
      EN(
        "Perfect gerund having + V3 marks the deletion as earlier than denied.",
        "Perfect gerund having + V3 đánh dấu việc xóa xảy ra trước denied.",
      ),
    ),
  },
  "passive-two-objects": {
    comparisons: [
      compare(
        EN("Person-first vs thing-first passive", "Bị động ưu tiên người và ưu tiên vật"),
        {
          label: "person focus",
          example: "She was given a prize.",
          meaning: EN("The recipient becomes subject.", "Người nhận trở thành chủ ngữ."),
        },
        {
          label: "thing focus",
          example: "A prize was given to her.",
          meaning: EN("The transferred thing becomes subject.", "Vật được trao trở thành chủ ngữ."),
        },
        EN(
          "Choose the passive subject according to what is already topical or important in the discourse.",
          "Chọn chủ ngữ bị động theo thông tin đang là chủ đề hoặc quan trọng trong diễn ngôn.",
        ),
      ),
    ],
    mistakes: [
      mistake(
        "A prize was given her.",
        "A prize was given to her.",
        EN(
          "When the thing becomes the passive subject with give, the recipient normally follows to.",
          "Khi vật trở thành chủ ngữ bị động với give, người nhận thường đi sau to.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Make a person-focused passive: ‘They sent us the schedule.’",
        "Đổi sang bị động ưu tiên người: ‘They sent us the schedule.’",
      ),
      "We were sent the schedule.",
      EN(
        "The indirect object us becomes the passive subject we.",
        "Tân ngữ gián tiếp us trở thành chủ ngữ bị động we.",
      ),
    ),
  },
  "reporting-passive": {
    uses: [
      use(
        EN("Distance the writer from the source", "Tạo khoảng cách với nguồn thông tin"),
        EN(
          "Reporting passives foreground the reported claim or subject while leaving the source general, unknown or deliberately backgrounded.",
          "Bị động tường thuật đưa thông tin/chủ thể được tường thuật lên trọng tâm và để nguồn ở mức chung, không rõ hoặc cố ý lùi nền.",
        ),
        "The company is believed to be preparing a sale.",
      ),
    ],
    mistakes: [
      mistake(
        "He is believed that he left.",
        "It is believed that he left. / He is believed to have left.",
        EN(
          "Choose either impersonal it + that-clause or subject + passive reporting verb + infinitive.",
          "Chọn hoặc it vô nhân xưng + mệnh đề that, hoặc chủ ngữ + động từ tường thuật bị động + infinitive.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Rewrite: ‘People say that the company is profitable.’",
        "Viết lại: ‘People say that the company is profitable.’",
      ),
      "The company is said to be profitable. / It is said that the company is profitable.",
      EN(
        "Both reporting-passive patterns remove the vague people agent.",
        "Cả hai mẫu bị động tường thuật đều loại tác nhân mơ hồ people.",
      ),
    ),
  },
  "reporting-verbs": {
    uses: [
      use(
        EN("Choose verb by both stance and complement pattern", "Chọn động từ theo cả thái độ và mẫu bổ ngữ"),
        EN(
          "Reporting verbs do more than replace say: admit signals acceptance, deny rejection, warn risk, advise recommendation, and each controls different grammar afterward.",
          "Reporting verb không chỉ thay say: admit biểu thị thừa nhận, deny phủ nhận, warn cảnh báo rủi ro, advise khuyên, và mỗi từ chi phối cấu trúc theo sau khác nhau.",
        ),
        "She warned us not to share the password.",
      ),
    ],
    comparisons: [
      compare(
        EN("Suggest vs advise", "Suggest và advise"),
        {
          label: "suggest",
          example: "She suggested waiting.",
          meaning: EN(
            "Normally V-ing or that-clause; no person + to-infinitive.",
            "Thường V-ing hoặc that-clause; không dùng người + to-infinitive.",
          ),
        },
        {
          label: "advise",
          example: "She advised us to wait.",
          meaning: EN("Can take person + to-infinitive.", "Có thể dùng người + to-infinitive."),
        },
        EN(
          "Learn the reporting verb together with its complement pattern.",
          "Học reporting verb cùng với mẫu bổ ngữ của nó.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN("Complete: ‘He admitted ___ the file.’ (delete)", "Hoàn thành: ‘Anh ấy thừa nhận ___ file.’ (delete)"),
      "deleting",
      EN("Admit selects a gerund in this pattern.", "Admit đi với gerund trong cấu trúc này."),
    ),
  },
  "reporting-distance": {
    comparisons: [
      compare(
        EN("Immediate/current vs distanced reporting", "Tường thuật gần/hiện tại và tạo khoảng cách"),
        {
          label: "current",
          example: "He said he works from home.",
          meaning: EN(
            "Speaker presents the arrangement as still current.",
            "Người nói trình bày sắp xếp này vẫn còn hiện tại.",
          ),
        },
        {
          label: "distanced",
          example: "He said he worked from home.",
          meaning: EN(
            "Past viewpoint; current status is less foregrounded.",
            "Góc nhìn quá khứ; trạng thái hiện tại ít được nhấn mạnh.",
          ),
        },
        EN(
          "Backshift can signal temporal/epistemic distance, so retaining tense may be a meaningful choice rather than an error.",
          "Backshift có thể báo khoảng cách thời gian/nhận thức, vì vậy giữ thì có thể là lựa chọn có nghĩa chứ không phải lỗi.",
        ),
      ),
    ],
    mistakes: [
      mistake(
        "The teacher said water boiled at 100°C. (when stating a still-valid general truth)",
        "The teacher said water boils at 100°C.",
        EN(
          "A still-valid general truth can naturally keep present tense in reported speech.",
          "Sự thật chung vẫn đúng có thể tự nhiên giữ hiện tại trong câu tường thuật.",
        ),
      ),
    ],
    quickCheck: quickCheck(
      EN(
        "Choose the natural current-truth version: ‘She said the office ___ at 9 every day.’ (opens/opened)",
        "Chọn phiên bản sự thật hiện tại tự nhiên: ‘Cô ấy nói văn phòng ___ lúc 9 giờ mỗi ngày.’ (opens/opened)",
      ),
      "opens",
      EN("If the schedule remains true, no backshift is required.", "Nếu lịch vẫn còn đúng, không bắt buộc lùi thì."),
    ),
  },
});
