import { DEEP_GRAMMAR_COMPLETIONS } from "./deep-completions";
import { ADVANCED_GRAMMAR_LESSONS } from "./lessons-advanced";
import { ESSENTIAL_GRAMMAR_LESSONS } from "./lessons-essential";
import { STRUCTURE_GRAMMAR_LESSONS } from "./lessons-structure";
import { compare, form, lesson, mistake, quickCheck, text, use } from "./lesson-builders";
import type { GrammarLesson, GrammarLessonCompletion, GrammarLessonMap, GrammarLocale, LocalizedText } from "./types";

const affirmative = text("Affirmative", "Khẳng định");
const negative = text("Negative", "Phủ định");
const question = text("Question", "Nghi vấn");

const DEEP_GRAMMAR_LESSONS: GrammarLessonMap = Object.freeze({
  "present-simple": lesson(
    text(
      "Use the present simple for what is generally true, repeated, stable or scheduled.",
      "Dùng hiện tại đơn cho điều thường đúng, lặp lại, ổn định hoặc có lịch cố định.",
    ),
    {
      aliases: ["do does", "daily routine", "facts", "schedule"],
      forms: [
        form(affirmative, "S + V1 / V-s(es)", "She works from home."),
        form(negative, "S + do/does not + V1", "He doesn't drive to work."),
        form(question, "Do/Does + S + V1?", "Do you work on Fridays?"),
      ],
      uses: [
        use(
          text("Habits and routines", "Thói quen và lịch sinh hoạt"),
          text("Repeated actions and regular routines.", "Hành động lặp lại và thói quen đều đặn."),
          "I usually walk to work.",
        ),
        use(
          text("Facts and states", "Sự thật và trạng thái"),
          text("Facts, opinions and states that are generally true.", "Sự thật, quan điểm và trạng thái thường đúng."),
          "Water boils at 100°C.",
        ),
        use(
          text("Schedules", "Lịch cố định"),
          text(
            "Timetables and fixed public schedules, including future events.",
            "Thời khóa biểu và lịch công cộng cố định, kể cả sự kiện tương lai.",
          ),
          "The train leaves at 7 tomorrow.",
        ),
      ],
      markers: ["always", "usually", "often", "sometimes", "never", "every day", "on Mondays"],
      comparisons: [
        compare(
          text("Present simple vs present continuous", "Hiện tại đơn và hiện tại tiếp diễn"),
          {
            label: "Present simple",
            example: "I work from home.",
            meaning: text("This is my normal arrangement.", "Đây là cách làm việc thông thường của tôi."),
          },
          {
            label: "Present continuous",
            example: "I'm working from home this week.",
            meaning: text("This is temporary around now.", "Đây là tình trạng tạm thời quanh hiện tại."),
          },
          text(
            "Choose simple for stable/repeated situations; continuous for temporary or in-progress situations.",
            "Chọn simple cho tình huống ổn định/lặp lại; continuous cho tình huống tạm thời hoặc đang diễn ra.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "She work every day.",
          "She works every day.",
          text(
            "Third-person singular subjects take -s/-es in affirmative sentences.",
            "Chủ ngữ ngôi thứ ba số ít thêm -s/-es trong câu khẳng định.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        text("My flight ___ at 9 tomorrow morning. (leave)", "Chuyến bay của tôi ___ lúc 9 giờ sáng mai. (leave)"),
        "leaves",
        text("A fixed timetable uses the present simple.", "Lịch trình cố định dùng hiện tại đơn."),
      ),
    },
  ),

  "present-continuous": lesson(
    text(
      "Use the present continuous for activity in progress, temporary situations, change and arranged future events.",
      "Dùng hiện tại tiếp diễn cho hành động đang diễn ra, tình huống tạm thời, sự thay đổi và kế hoạch tương lai đã sắp xếp.",
    ),
    {
      aliases: ["am is are ing", "happening now", "temporary"],
      forms: [
        form(affirmative, "S + am/is/are + V-ing", "She is talking to a client."),
        form(negative, "S + am/is/are not + V-ing", "They aren't working today."),
        form(question, "Am/Is/Are + S + V-ing?", "Are you waiting for someone?"),
      ],
      uses: [
        use(
          text("Happening now", "Đang diễn ra lúc nói"),
          text("An activity around the moment of speaking.", "Một hoạt động đang diễn ra quanh thời điểm nói."),
          "I'm reading your message now.",
        ),
        use(
          text("Temporary situations", "Tình huống tạm thời"),
          text(
            "A temporary arrangement around the current period.",
            "Một tình huống tạm thời trong giai đoạn hiện tại.",
          ),
          "She's staying with friends this month.",
        ),
        use(
          text("Arranged future", "Tương lai đã sắp xếp"),
          text("A future plan with a concrete arrangement.", "Kế hoạch tương lai đã có sắp xếp cụ thể."),
          "We're meeting the team at 3 tomorrow.",
        ),
      ],
      markers: ["now", "right now", "at the moment", "currently", "this week", "these days"],
      comparisons: [
        compare(
          text("Present continuous vs present simple", "Hiện tại tiếp diễn và hiện tại đơn"),
          {
            label: "Continuous",
            example: "I'm living in Hanoi for three months.",
            meaning: text("Temporary.", "Tạm thời."),
          },
          {
            label: "Simple",
            example: "I live in Hanoi.",
            meaning: text("Stable or normal situation.", "Tình huống ổn định hoặc thông thường."),
          },
          text(
            "Stative verbs such as know, believe and need are normally not used in the continuous form.",
            "Các động từ trạng thái như know, believe, need thường không dùng ở dạng tiếp diễn.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "I am knowing the answer.",
          "I know the answer.",
          text(
            "Know is normally a stative verb, so use the simple form.",
            "Know thường là động từ trạng thái nên dùng dạng simple.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        text("Please be quiet. I ___ to concentrate. (try)", "Làm ơn yên lặng. Tôi ___ tập trung. (try)"),
        "am trying",
        text("The action is in progress now.", "Hành động đang diễn ra ngay lúc nói."),
      ),
    },
  ),

  "present-perfect": lesson(
    text(
      "Use the present perfect when a past event matters now and the finished past time is not the focus.",
      "Dùng hiện tại hoàn thành khi một sự việc quá khứ có liên hệ với hiện tại và thời điểm quá khứ đã kết thúc không phải trọng tâm.",
    ),
    {
      aliases: ["have has v3", "have done", "since for", "already yet"],
      forms: [
        form(affirmative, "S + have/has + V3", "She has finished the report."),
        form(negative, "S + have/has not + V3", "I haven't finished yet."),
        form(question, "Have/Has + S + V3?", "Have you finished the report?"),
      ],
      uses: [
        use(
          text("Experience", "Trải nghiệm"),
          text(
            "Life experience when the exact finished time is not important.",
            "Trải nghiệm khi thời điểm quá khứ chính xác không quan trọng.",
          ),
          "I've visited Japan twice.",
        ),
        use(
          text("Result now", "Kết quả ở hiện tại"),
          text("A past action with a present consequence.", "Hành động quá khứ có kết quả ở hiện tại."),
          "I've lost my keys, so I can't get in.",
        ),
        use(
          text("Unfinished time", "Khoảng thời gian chưa kết thúc"),
          text("Events inside a time period that is still open.", "Sự việc trong khoảng thời gian vẫn chưa kết thúc."),
          "I've had three meetings today.",
        ),
        use(
          text("From past until now", "Từ quá khứ đến hiện tại"),
          text(
            "A state that started before now and still continues.",
            "Trạng thái bắt đầu trong quá khứ và vẫn tiếp tục.",
          ),
          "I've lived here for five years.",
        ),
      ],
      markers: ["already", "yet", "just", "ever", "never", "since", "for", "recently", "so far"],
      comparisons: [
        compare(
          text("Present perfect vs past simple", "Hiện tại hoàn thành và quá khứ đơn"),
          {
            label: "Present perfect",
            example: "I've seen that film.",
            meaning: text(
              "No finished past time is stated; the experience matters now.",
              "Không nêu thời điểm quá khứ đã kết thúc; trải nghiệm liên quan tới hiện tại.",
            ),
          },
          {
            label: "Past simple",
            example: "I saw that film last night.",
            meaning: text(
              "The event belongs to a finished past time.",
              "Sự việc thuộc một thời điểm quá khứ đã kết thúc.",
            ),
          },
          text(
            "Do not normally combine the present perfect with finished-time expressions such as yesterday, last year or in 2020.",
            "Thông thường không dùng hiện tại hoàn thành với mốc thời gian đã kết thúc như yesterday, last year hoặc in 2020.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "I've seen him yesterday.",
          "I saw him yesterday.",
          text(
            "Yesterday is a finished past time, so use the past simple.",
            "Yesterday là thời gian quá khứ đã kết thúc nên dùng quá khứ đơn.",
          ),
        ),
        mistake(
          "I have went there.",
          "I have gone there.",
          text(
            "Have/has is followed by the past participle (V3), not the past form (V2).",
            "Have/has đi với past participle (V3), không phải dạng quá khứ V2.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        text("We ___ each other since university. (know)", "Chúng tôi ___ nhau từ thời đại học. (know)"),
        "have known",
        text(
          "Since marks a starting point for a state continuing until now.",
          "Since đánh dấu điểm bắt đầu của trạng thái kéo dài đến hiện tại.",
        ),
      ),
    },
  ),

  "present-perfect-continuous": lesson(
    text(
      "Use the present perfect continuous to focus on an activity or duration continuing up to now or leaving a present result.",
      "Dùng hiện tại hoàn thành tiếp diễn để nhấn mạnh hoạt động hoặc khoảng thời gian kéo dài đến hiện tại, hoặc để lại kết quả hiện tại.",
    ),
    {
      aliases: ["have been doing", "has been doing", "duration until now"],
      forms: [
        form(affirmative, "S + have/has been + V-ing", "I've been studying for two hours."),
        form(negative, "S + have/has not been + V-ing", "She hasn't been sleeping well."),
        form(question, "Have/Has + S + been + V-ing?", "Have you been waiting long?"),
      ],
      uses: [
        use(
          text("Duration to now", "Khoảng thời gian kéo dài đến hiện tại"),
          text("Emphasize how long an activity has continued.", "Nhấn mạnh hoạt động đã kéo dài bao lâu."),
          "They've been working since 8 a.m.",
        ),
        use(
          text("Recent activity with evidence", "Hoạt động gần đây có dấu hiệu hiện tại"),
          text(
            "The activity may have just stopped, but its result is visible now.",
            "Hoạt động có thể vừa dừng nhưng kết quả vẫn thấy ở hiện tại.",
          ),
          "You're wet. Have you been running?",
        ),
      ],
      markers: ["for", "since", "all day", "lately", "recently", "how long"],
      comparisons: [
        compare(
          text("Present perfect continuous vs present perfect", "Hiện tại hoàn thành tiếp diễn và hiện tại hoàn thành"),
          {
            label: "Continuous",
            example: "I've been reading the book.",
            meaning: text(
              "Focus on activity or duration; it may be unfinished.",
              "Tập trung vào hoạt động hoặc thời lượng; có thể chưa xong.",
            ),
          },
          {
            label: "Perfect",
            example: "I've read the book.",
            meaning: text("Focus on completion or result.", "Tập trung vào việc hoàn thành hoặc kết quả."),
          },
          text(
            "Use the simple perfect more often with stative verbs and when the number/result matters.",
            "Thường dùng perfect đơn với động từ trạng thái và khi số lượng/kết quả quan trọng.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "I've been knowing her for years.",
          "I've known her for years.",
          text(
            "Know is stative, so the present perfect simple is normally used.",
            "Know là động từ trạng thái nên thường dùng hiện tại hoàn thành đơn.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        text("You look tired. ___ you ___ all night? (work)", "Bạn trông mệt. ___ bạn ___ cả đêm à? (work)"),
        "Have you been working",
        text(
          "The current evidence points to a recent ongoing activity.",
          "Dấu hiệu hiện tại cho thấy một hoạt động gần đây kéo dài.",
        ),
      ),
    },
  ),

  "past-simple": lesson(
    text(
      "Use the past simple for completed events, states and sequences inside a finished past time.",
      "Dùng quá khứ đơn cho sự kiện, trạng thái và chuỗi hành động đã hoàn tất trong thời gian quá khứ đã kết thúc.",
    ),
    {
      aliases: ["did v1", "v2", "yesterday", "finished past"],
      forms: [
        form(affirmative, "S + V2 / -ed", "We moved here in 2022."),
        form(negative, "S + did not + V1", "We didn't move last year."),
        form(question, "Did + S + V1?", "Did you call her?"),
      ],
      uses: [
        use(
          text("Finished event", "Sự việc đã hoàn tất"),
          text("An event at a finished past time.", "Sự việc tại một thời điểm quá khứ đã kết thúc."),
          "I met her yesterday.",
        ),
        use(
          text("Past sequence", "Chuỗi hành động quá khứ"),
          text("A sequence of completed actions in a story.", "Chuỗi hành động đã hoàn tất trong một câu chuyện."),
          "He opened the door, walked in and sat down.",
        ),
      ],
      markers: ["yesterday", "last week", "ago", "in 2020", "when I was..."],
      comparisons: [
        compare(
          text("Past simple vs present perfect", "Quá khứ đơn và hiện tại hoàn thành"),
          {
            label: "Past simple",
            example: "I visited Rome in 2023.",
            meaning: text("Finished past time.", "Thời gian quá khứ đã kết thúc."),
          },
          {
            label: "Present perfect",
            example: "I've visited Rome.",
            meaning: text(
              "Experience without a finished-time focus.",
              "Trải nghiệm không tập trung vào thời điểm quá khứ đã kết thúc.",
            ),
          },
          text(
            "A finished-time marker strongly points to the past simple.",
            "Một mốc thời gian đã kết thúc thường là dấu hiệu rõ để dùng quá khứ đơn.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "Did you went there?",
          "Did you go there?",
          text("After did, use the base verb (V1).", "Sau did dùng động từ nguyên mẫu V1."),
        ),
      ],
      quickCheck: quickCheck(
        text("I ___ the email two hours ago. (send)", "Tôi ___ email hai giờ trước. (send)"),
        "sent",
        text("Two hours ago is a finished past time.", "Two hours ago là thời gian quá khứ đã kết thúc."),
      ),
    },
  ),

  "past-continuous": lesson(
    text(
      "Use the past continuous to show an action in progress around a past moment, often as background to another event.",
      "Dùng quá khứ tiếp diễn cho hành động đang diễn ra quanh một thời điểm quá khứ, thường làm bối cảnh cho sự kiện khác.",
    ),
    {
      aliases: ["was were ing", "past background", "while"],
      forms: [
        form(affirmative, "S + was/were + V-ing", "I was cooking at 7."),
        form(negative, "S + was/were not + V-ing", "They weren't sleeping."),
        form(question, "Was/Were + S + V-ing?", "Were you driving when she called?"),
      ],
      uses: [
        use(
          text("Background action", "Hành động nền"),
          text("Set the scene around a past time.", "Tạo bối cảnh quanh một thời điểm quá khứ."),
          "It was raining and people were running for cover.",
        ),
        use(
          text("Interrupted activity", "Hoạt động bị xen vào"),
          text(
            "An activity was in progress when a shorter event happened.",
            "Một hoạt động đang diễn ra khi một sự kiện ngắn hơn xảy ra.",
          ),
          "I was showering when the phone rang.",
        ),
      ],
      markers: ["while", "when", "at 8 last night", "all evening"],
      comparisons: [
        compare(
          text("Past continuous vs past simple", "Quá khứ tiếp diễn và quá khứ đơn"),
          {
            label: "Continuous",
            example: "I was driving home...",
            meaning: text("Ongoing background.", "Hành động nền đang diễn ra."),
          },
          {
            label: "Past simple",
            example: "...when the car stopped.",
            meaning: text("Completed event that advances the story.", "Sự kiện hoàn tất làm câu chuyện tiến lên."),
          },
          text(
            "Continuous often provides the frame; simple often names the event inside that frame.",
            "Continuous thường tạo khung bối cảnh; simple thường nêu sự kiện xảy ra trong khung đó.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        text("While I ___ dinner, the lights went out. (make)", "Trong khi tôi ___ bữa tối thì điện tắt. (make)"),
        "was making",
        text(
          "The cooking was already in progress when the shorter event happened.",
          "Việc nấu ăn đang diễn ra khi sự kiện ngắn hơn xảy ra.",
        ),
      ),
    },
  ),

  "past-perfect": lesson(
    text(
      "Use the past perfect to make the earlier of two past times explicit.",
      "Dùng quá khứ hoàn thành để làm rõ sự việc xảy ra sớm hơn trong hai mốc quá khứ.",
    ),
    {
      aliases: ["had v3", "earlier past", "before past"],
      forms: [
        form(affirmative, "S + had + V3", "She had left before I arrived."),
        form(negative, "S + had not + V3", "I hadn't seen the message."),
        form(question, "Had + S + V3?", "Had they met before?"),
      ],
      uses: [
        use(
          text("Earlier past", "Quá khứ xảy ra trước"),
          text(
            "Show that one past event happened before another past reference point.",
            "Cho thấy một sự việc quá khứ xảy ra trước một mốc quá khứ khác.",
          ),
          "By the time we arrived, the film had started.",
        ),
      ],
      markers: ["by the time", "before", "after", "already", "never before"],
      comparisons: [
        compare(
          text("Past perfect vs past simple", "Quá khứ hoàn thành và quá khứ đơn"),
          {
            label: "Past perfect",
            example: "The train had left...",
            meaning: text("Earlier past event.", "Sự kiện quá khứ xảy ra trước."),
          },
          {
            label: "Past simple",
            example: "...when we reached the station.",
            meaning: text("Later past reference point.", "Mốc quá khứ xảy ra sau."),
          },
          text(
            "Use past perfect when the time order needs to be made explicit; do not use it mechanically for every earlier sentence.",
            "Dùng past perfect khi cần làm rõ thứ tự thời gian; không cần dùng máy móc cho mọi câu xảy ra trước.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "When I arrived, she has left.",
          "When I arrived, she had left.",
          text(
            "Both reference points are in the past, so the earlier one takes past perfect.",
            "Cả hai mốc đều ở quá khứ nên mốc xảy ra trước dùng past perfect.",
          ),
        ),
      ],
    },
  ),

  "past-perfect-continuous": lesson(
    text(
      "Use the past perfect continuous to emphasize how long an activity had been continuing before a later past point.",
      "Dùng quá khứ hoàn thành tiếp diễn để nhấn mạnh một hoạt động đã kéo dài bao lâu trước một mốc quá khứ sau đó.",
    ),
    {
      aliases: ["had been doing", "duration before past"],
      forms: [
        form(affirmative, "S + had been + V-ing", "They had been waiting for an hour before the bus came."),
        form(negative, "S + had not been + V-ing", "She hadn't been sleeping well."),
        form(question, "Had + S + been + V-ing?", "Had you been working long?"),
      ],
      uses: [
        use(
          text("Duration before a past point", "Khoảng thời gian trước một mốc quá khứ"),
          text(
            "Focus on the ongoing activity or its duration before another past event.",
            "Tập trung vào hoạt động đang kéo dài hoặc thời lượng trước một sự kiện quá khứ khác.",
          ),
          "He was tired because he had been driving all night.",
        ),
      ],
      markers: ["for", "since", "all day", "before", "until then"],
      comparisons: [
        compare(
          text("Past perfect continuous vs past perfect", "Quá khứ hoàn thành tiếp diễn và quá khứ hoàn thành"),
          {
            label: "Continuous",
            example: "She had been writing for hours.",
            meaning: text("Activity/duration.", "Hoạt động/thời lượng."),
          },
          {
            label: "Perfect",
            example: "She had written three pages.",
            meaning: text("Completed result/quantity.", "Kết quả/số lượng hoàn thành."),
          },
          text(
            "Choose continuous for process and duration; simple perfect for completed result or quantity.",
            "Chọn continuous cho quá trình và thời lượng; perfect đơn cho kết quả hoặc số lượng hoàn thành.",
          ),
        ),
      ],
    },
  ),

  "future-will": lesson(
    text(
      "Use will for neutral predictions, spontaneous decisions, promises, offers and willingness.",
      "Dùng will cho dự đoán trung tính, quyết định tức thời, lời hứa, đề nghị và sự sẵn lòng.",
    ),
    {
      aliases: ["will v1", "spontaneous decision", "prediction"],
      forms: [
        form(affirmative, "S + will + V1", "I'll call you tonight."),
        form(negative, "S + will not (won't) + V1", "It won't take long."),
        form(question, "Will + S + V1?", "Will you help me?"),
      ],
      uses: [
        use(
          text("Prediction", "Dự đoán"),
          text(
            "A prediction based on opinion or neutral expectation.",
            "Dự đoán dựa trên quan điểm hoặc kỳ vọng chung.",
          ),
          "I think prices will fall.",
        ),
        use(
          text("Decision now", "Quyết định ngay lúc nói"),
          text("A decision made at the moment of speaking.", "Quyết định được đưa ra ngay lúc nói."),
          "The phone's ringing — I'll get it.",
        ),
        use(
          text("Promise / offer", "Lời hứa / đề nghị"),
          text("Commit to or offer an action.", "Cam kết hoặc đề nghị thực hiện hành động."),
          "I'll send it by Friday.",
        ),
      ],
      markers: ["I think", "probably", "maybe", "I promise"],
      comparisons: [
        compare(
          text("Will vs going to", "Will và going to"),
          {
            label: "Will",
            example: "I'll answer it.",
            meaning: text("Decision made now.", "Quyết định ngay lúc nói."),
          },
          {
            label: "Going to",
            example: "I'm going to call her tonight.",
            meaning: text("Prior intention or visible evidence.", "Ý định đã có trước hoặc dựa trên dấu hiệu rõ."),
          },
          text(
            "Both can predict, but going to often highlights present evidence or an existing intention.",
            "Cả hai đều có thể dự đoán, nhưng going to thường nhấn mạnh dấu hiệu hiện tại hoặc ý định đã có sẵn.",
          ),
        ),
      ],
    },
  ),

  "be-going-to": lesson(
    text(
      "Use be going to for an intention decided before speaking or a prediction based on present evidence.",
      "Dùng be going to cho ý định đã quyết định trước khi nói hoặc dự đoán dựa trên dấu hiệu hiện tại.",
    ),
    {
      aliases: ["going to future", "intention", "evidence prediction"],
      forms: [
        form(affirmative, "S + am/is/are going to + V1", "We're going to move next month."),
        form(negative, "S + am/is/are not going to + V1", "I'm not going to buy it."),
        form(question, "Am/Is/Are + S + going to + V1?", "Are you going to apply?"),
      ],
      uses: [
        use(
          text("Prior intention", "Ý định đã có trước"),
          text("The plan existed before the moment of speaking.", "Kế hoạch đã tồn tại trước thời điểm nói."),
          "I'm going to learn Spanish this year.",
        ),
        use(
          text("Evidence-based prediction", "Dự đoán dựa trên dấu hiệu"),
          text("Present evidence makes the result likely.", "Dấu hiệu hiện tại khiến kết quả có khả năng xảy ra."),
          "Look at those clouds. It's going to rain.",
        ),
      ],
      comparisons: [
        compare(
          text("Going to vs present continuous", "Going to và hiện tại tiếp diễn"),
          {
            label: "Going to",
            example: "I'm going to visit Anna.",
            meaning: text("Intention; details may not be fixed.", "Ý định; chi tiết có thể chưa cố định."),
          },
          {
            label: "Present continuous",
            example: "I'm meeting Anna at 6.",
            meaning: text("Concrete arrangement.", "Sắp xếp cụ thể."),
          },
          text(
            "Use the present continuous when arrangements such as time/place are already fixed.",
            "Dùng hiện tại tiếp diễn khi các sắp xếp như thời gian/địa điểm đã cụ thể.",
          ),
        ),
      ],
    },
  ),

  "present-continuous-future": lesson(
    text(
      "Use the present continuous for a future arrangement that has already been organized.",
      "Dùng hiện tại tiếp diễn cho kế hoạch tương lai đã được sắp xếp cụ thể.",
    ),
    {
      aliases: ["future arrangement", "meeting tomorrow"],
      forms: [
        form(affirmative, "S + am/is/are + V-ing + future time", "I'm meeting the dentist at 10 tomorrow."),
        form(negative, "S + am/is/are not + V-ing + future time", "We're not travelling this weekend."),
        form(question, "Am/Is/Are + S + V-ing + future time?", "Are you coming tonight?"),
      ],
      uses: [
        use(
          text("Personal arrangement", "Sắp xếp cá nhân"),
          text(
            "A plan with practical details or another person involved.",
            "Kế hoạch đã có chi tiết thực tế hoặc liên quan người khác.",
          ),
          "We're having dinner with Mai on Friday.",
        ),
      ],
      markers: ["tomorrow", "tonight", "this weekend", "on Friday", "at 6"],
    },
  ),

  "present-simple-future": lesson(
    text(
      "Use the present simple for timetables, programmes and fixed schedules.",
      "Dùng hiện tại đơn cho thời khóa biểu, chương trình và lịch cố định.",
    ),
    {
      aliases: ["timetable future", "schedule future"],
      forms: [form(text("Schedule", "Lịch"), "S + V1 / V-s(es) + future time", "The conference starts at 9 tomorrow.")],
      uses: [
        use(
          text("Fixed timetable", "Lịch cố định"),
          text(
            "The event is controlled by a timetable or programme rather than a personal arrangement.",
            "Sự kiện do lịch trình/chương trình quyết định chứ không phải sắp xếp cá nhân.",
          ),
          "The last train leaves at 11:30.",
        ),
      ],
      comparisons: [
        compare(
          text("Schedule vs arrangement", "Lịch cố định và sắp xếp cá nhân"),
          {
            label: "Present simple",
            example: "The film starts at 8.",
            meaning: text("Official schedule.", "Lịch chính thức."),
          },
          {
            label: "Present continuous",
            example: "We're seeing the film at 8.",
            meaning: text("Our personal arrangement.", "Sắp xếp cá nhân của chúng ta."),
          },
          text(
            "Same future time, different viewpoint: timetable vs personal arrangement.",
            "Cùng thời gian tương lai nhưng khác góc nhìn: lịch cố định và sắp xếp cá nhân.",
          ),
        ),
      ],
    },
  ),

  "future-continuous": lesson(
    text(
      "Use the future continuous for an activity that will be in progress at a particular future time, or for a neutral question about plans.",
      "Dùng tương lai tiếp diễn cho hoạt động sẽ đang diễn ra tại một thời điểm tương lai, hoặc để hỏi trung tính về kế hoạch.",
    ),
    {
      aliases: ["will be doing", "in progress future"],
      forms: [
        form(affirmative, "S + will be + V-ing", "This time tomorrow, I'll be flying to Seoul."),
        form(negative, "S + will not be + V-ing", "I won't be working tonight."),
        form(question, "Will + S + be + V-ing?", "Will you be using the car later?"),
      ],
      uses: [
        use(
          text("Future in progress", "Đang diễn ra trong tương lai"),
          text(
            "View an activity from inside a future time window.",
            "Nhìn một hoạt động từ bên trong một khoảng thời gian tương lai.",
          ),
          "At 9, we'll be presenting the results.",
        ),
        use(
          text("Neutral enquiry", "Câu hỏi trung tính"),
          text(
            "Ask about someone's expected plan without sounding like a request.",
            "Hỏi về kế hoạch dự kiến của ai đó mà không tạo cảm giác yêu cầu.",
          ),
          "Will you be staying for dinner?",
        ),
      ],
      markers: ["this time tomorrow", "at 8 tomorrow", "all day tomorrow"],
    },
  ),

  "future-perfect": lesson(
    text(
      "Use the future perfect for something that will be complete before a future deadline or reference point.",
      "Dùng tương lai hoàn thành cho việc sẽ hoàn tất trước một hạn hoặc mốc tương lai.",
    ),
    {
      aliases: ["will have v3", "by future time"],
      forms: [
        form(affirmative, "S + will have + V3", "By Friday, we'll have finished the project."),
        form(negative, "S + will not have + V3", "She won't have arrived by then."),
        form(question, "Will + S + have + V3?", "Will you have finished by noon?"),
      ],
      uses: [
        use(
          text("Completed before future point", "Hoàn tất trước mốc tương lai"),
          text(
            "Look back from a future point at a completed result.",
            "Nhìn ngược từ một mốc tương lai về kết quả đã hoàn tất.",
          ),
          "By next year, I'll have worked here for a decade.",
        ),
      ],
      markers: ["by", "by then", "by the time", "before", "by next year"],
    },
  ),

  "future-perfect-continuous": lesson(
    text(
      "Use the future perfect continuous to emphasize the duration of an activity up to a future point.",
      "Dùng tương lai hoàn thành tiếp diễn để nhấn mạnh thời lượng của hoạt động kéo dài đến một mốc tương lai.",
    ),
    {
      aliases: ["will have been doing", "duration future"],
      forms: [
        form(affirmative, "S + will have been + V-ing", "In June, I'll have been working here for ten years."),
        form(question, "Will + S + have been + V-ing?", "How long will you have been living there by then?"),
      ],
      uses: [
        use(
          text("Duration up to a future point", "Thời lượng đến mốc tương lai"),
          text(
            "Measure an ongoing activity from a future viewpoint.",
            "Đo thời lượng hoạt động đang tiếp diễn từ góc nhìn tương lai.",
          ),
          "By 6 p.m., she will have been driving for eight hours.",
        ),
      ],
      markers: ["for", "by", "by then", "by next month"],
    },
  ),

  "used-to": lesson(
    text(
      "Use used to for a past habit or state that is no longer true now.",
      "Dùng used to cho thói quen hoặc trạng thái trong quá khứ không còn đúng ở hiện tại.",
    ),
    {
      aliases: ["past habit no longer", "didn't use to"],
      forms: [
        form(affirmative, "S + used to + V1", "I used to live near the sea."),
        form(negative, "S + didn't use to + V1", "I didn't use to drink coffee."),
        form(question, "Did + S + use to + V1?", "Did you use to play football?"),
      ],
      uses: [
        use(
          text("Past habit or state", "Thói quen hoặc trạng thái quá khứ"),
          text(
            "Contrast a repeated action or state in the past with the situation now.",
            "Đối chiếu thói quen hoặc trạng thái trong quá khứ với hiện tại.",
          ),
          "She used to be very shy.",
        ),
      ],
      comparisons: [
        compare(
          text("Used to vs would", "Used to và would"),
          {
            label: "Used to",
            example: "We used to live there.",
            meaning: text("Past habits and states.", "Thói quen và trạng thái quá khứ."),
          },
          {
            label: "Would",
            example: "Every summer, we'd swim in the river.",
            meaning: text(
              "Repeated past actions, not normally states.",
              "Hành động lặp lại trong quá khứ, thường không dùng cho trạng thái.",
            ),
          },
          text(
            "Use used to when introducing the old situation or when describing a past state.",
            "Dùng used to khi giới thiệu tình huống cũ hoặc mô tả trạng thái quá khứ.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "I didn't used to like it.",
          "I didn't use to like it.",
          text("After did/didn't, use the base form: use.", "Sau did/didn't dùng dạng nguyên mẫu: use."),
        ),
      ],
    },
  ),

  "would-past-habit": lesson(
    text(
      "Use would for repeated past actions once the past time frame is already clear.",
      "Dùng would cho hành động lặp lại trong quá khứ khi bối cảnh thời gian quá khứ đã rõ.",
    ),
    {
      aliases: ["would past habits", "repeated past"],
      forms: [
        form(
          text("Repeated action", "Hành động lặp lại"),
          "S + would + V1",
          "On summer evenings, we'd sit outside for hours.",
        ),
      ],
      uses: [
        use(
          text("Narrative habit", "Thói quen trong kể chuyện"),
          text(
            "Describe repeated actions in an established past context.",
            "Mô tả hành động lặp lại trong bối cảnh quá khứ đã được thiết lập.",
          ),
          "When I was a child, my grandfather would tell us stories.",
        ),
      ],
      notes: [
        text(
          "Would is not normally used for past states such as know, own or live when used statively; used to is safer there.",
          "Would thường không dùng cho trạng thái quá khứ như know, own hoặc live khi mang nghĩa trạng thái; used to phù hợp hơn.",
        ),
      ],
    },
  ),

  "zero-conditional": lesson(
    text(
      "Use the zero conditional for general truths and results that reliably follow a condition.",
      "Dùng câu điều kiện loại 0 cho sự thật chung và kết quả luôn hoặc thường xảy ra khi điều kiện được đáp ứng.",
    ),
    {
      aliases: ["if present present", "general truth conditional"],
      forms: [form(text("Pattern", "Công thức"), "If + present simple, present simple", "If you heat ice, it melts.")],
      uses: [
        use(
          text("Fact / rule", "Sự thật / quy luật"),
          text(
            "The relationship is generally true, not a one-time future prediction.",
            "Mối quan hệ mang tính chung, không phải dự đoán tương lai một lần.",
          ),
          "If people don't sleep enough, they feel tired.",
        ),
      ],
      markers: ["if", "when", "whenever"],
      comparisons: [
        compare(
          text("Zero vs first conditional", "Điều kiện loại 0 và loại 1"),
          {
            label: "Zero",
            example: "If I drink coffee late, I can't sleep.",
            meaning: text("General pattern.", "Quy luật/thói quen chung."),
          },
          {
            label: "First",
            example: "If I drink coffee tonight, I won't sleep.",
            meaning: text("Specific realistic future situation.", "Tình huống tương lai cụ thể và thực tế."),
          },
          text(
            "Zero describes what normally happens; first describes what may happen in a particular future case.",
            "Loại 0 mô tả điều thường xảy ra; loại 1 mô tả điều có thể xảy ra trong một trường hợp tương lai cụ thể.",
          ),
        ),
      ],
    },
  ),

  "first-conditional": lesson(
    text(
      "Use the first conditional for a realistic or possible future condition and its likely consequence.",
      "Dùng câu điều kiện loại 1 cho điều kiện tương lai thực tế/có khả năng và kết quả của nó.",
    ),
    {
      aliases: ["if present will", "real future conditional"],
      forms: [
        form(text("Pattern", "Công thức"), "If + present simple, will + V1", "If it rains, we'll stay home."),
        form(
          text("Alternative result", "Kết quả thay thế"),
          "If + present simple, modal/imperative",
          "If you finish early, call me.",
        ),
      ],
      uses: [
        use(
          text("Real future possibility", "Khả năng tương lai thực tế"),
          text("The condition is open and genuinely possible.", "Điều kiện vẫn mở và thực sự có thể xảy ra."),
          "If I get the job, I'll move to Singapore.",
        ),
      ],
      markers: ["if", "unless", "as long as", "provided that"],
      comparisons: [
        compare(
          text("First vs second conditional", "Điều kiện loại 1 và loại 2"),
          {
            label: "First",
            example: "If I have time, I'll help.",
            meaning: text("Realistic/open possibility.", "Khả năng thực tế/còn mở."),
          },
          {
            label: "Second",
            example: "If I had more time, I'd help.",
            meaning: text("Imagined or less likely situation.", "Tình huống giả định hoặc ít khả năng hơn."),
          },
          text(
            "The tense choice signals the speaker's view of reality, not simply future vs present time.",
            "Lựa chọn thì thể hiện cách người nói nhìn mức độ thực tế, không chỉ đơn giản là tương lai hay hiện tại.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "If it will rain, we'll stay home.",
          "If it rains, we'll stay home.",
          text(
            "In a normal first-conditional if-clause, use the present simple rather than will.",
            "Trong mệnh đề if thông thường của loại 1, dùng hiện tại đơn thay vì will.",
          ),
        ),
      ],
    },
  ),

  "second-conditional": lesson(
    text(
      "Use the second conditional to imagine an unreal, unlikely or deliberately hypothetical present/future situation.",
      "Dùng câu điều kiện loại 2 để tưởng tượng tình huống hiện tại/tương lai không có thật, ít khả năng hoặc mang tính giả định.",
    ),
    {
      aliases: ["if past would", "unreal present", "hypothetical"],
      forms: [
        form(
          text("Pattern", "Công thức"),
          "If + past simple, would + V1",
          "If I had more time, I would learn Japanese.",
        ),
        form(text("With be", "Với động từ be"), "If + S + were..., S + would + V1", "If I were you, I'd wait."),
      ],
      uses: [
        use(
          text("Imagined present/future", "Hiện tại/tương lai giả định"),
          text("Distance the situation from reality.", "Đặt tình huống xa thực tế hơn."),
          "If we lived closer, we'd see each other more often.",
        ),
        use(
          text("Advice", "Lời khuyên"),
          text(
            "If I were you is a conventional way to give advice.",
            "If I were you là cách phổ biến để đưa lời khuyên.",
          ),
          "If I were you, I'd apologize.",
        ),
      ],
      comparisons: [
        compare(
          text("Second vs first conditional", "Điều kiện loại 2 và loại 1"),
          {
            label: "Second",
            example: "If I won the lottery, I'd travel.",
            meaning: text("Imagined/remote.", "Giả định/xa thực tế."),
          },
          {
            label: "First",
            example: "If I win the competition, I'll celebrate.",
            meaning: text("Open realistic possibility.", "Khả năng thực tế còn mở."),
          },
          text(
            "Past form in the second conditional marks distance from reality, not past time.",
            "Dạng quá khứ trong loại 2 đánh dấu khoảng cách với thực tế, không phải thời gian quá khứ.",
          ),
        ),
      ],
    },
  ),

  "third-conditional": lesson(
    text(
      "Use the third conditional to imagine a different past and a result that can no longer happen.",
      "Dùng câu điều kiện loại 3 để tưởng tượng một quá khứ khác và kết quả giờ không thể thay đổi.",
    ),
    {
      aliases: ["if had v3 would have v3", "unreal past", "past regret"],
      forms: [
        form(text("Pattern", "Công thức"), "If + had + V3, would have + V3", "If I'd known, I would have called you."),
      ],
      uses: [
        use(
          text("Unreal past", "Quá khứ không có thật"),
          text(
            "Both the condition and result belong to a past that is already fixed.",
            "Cả điều kiện và kết quả thuộc một quá khứ đã không thể thay đổi.",
          ),
          "If we had left earlier, we wouldn't have missed the train.",
        ),
      ],
      markers: ["if", "had", "would have", "could have", "might have"],
      comparisons: [
        compare(
          text("Third vs second conditional", "Điều kiện loại 3 và loại 2"),
          {
            label: "Third",
            example: "If I had studied, I would have passed.",
            meaning: text("Past is fixed; imagining another past.", "Quá khứ đã cố định; tưởng tượng quá khứ khác."),
          },
          {
            label: "Second",
            example: "If I studied more, I would pass.",
            meaning: text("Imagined present/future situation.", "Tình huống hiện tại/tương lai giả định."),
          },
          text(
            "Third conditional is about a missed or alternative past; second is about present/future distance from reality.",
            "Loại 3 nói về quá khứ đã bỏ lỡ/thay thế; loại 2 nói về khoảng cách với thực tế ở hiện tại/tương lai.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "If I would have known, I would have called.",
          "If I had known, I would have called.",
          text(
            "Use past perfect in the if-clause; would have belongs in the result clause.",
            "Dùng past perfect trong mệnh đề if; would have nằm ở mệnh đề kết quả.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        text(
          "If we ___ earlier, we wouldn't have missed the train. (leave)",
          "Nếu chúng tôi ___ sớm hơn, chúng tôi đã không lỡ tàu. (leave)",
        ),
        "had left",
        text(
          "The condition is an unreal past condition, so use past perfect.",
          "Điều kiện thuộc quá khứ không có thật nên dùng past perfect.",
        ),
      ),
    },
  ),

  "mixed-conditionals": lesson(
    text(
      "Mixed conditionals connect a condition and result that belong to different time frames.",
      "Câu điều kiện hỗn hợp nối điều kiện và kết quả thuộc hai mốc thời gian khác nhau.",
    ),
    {
      aliases: ["mixed conditional", "past condition present result"],
      forms: [
        form(
          text("Past condition → present result", "Điều kiện quá khứ → kết quả hiện tại"),
          "If + had + V3, would + V1",
          "If I'd taken that job, I would live in Tokyo now.",
        ),
        form(
          text("Present condition → past result", "Điều kiện hiện tại → kết quả quá khứ"),
          "If + past simple, would have + V3",
          "If I were more organized, I wouldn't have missed the deadline.",
        ),
      ],
      uses: [
        use(
          text("Cross-time cause and effect", "Nguyên nhân-kết quả khác thời điểm"),
          text(
            "Use a mixed form only when the condition and result genuinely point to different times.",
            "Chỉ dùng mixed khi điều kiện và kết quả thực sự thuộc các thời điểm khác nhau.",
          ),
          "If she hadn't moved abroad, we'd still see her every week.",
        ),
      ],
      notes: [
        text(
          "Do not memorize mixed conditionals as a single type; identify the time of the condition and the time of the result separately.",
          "Đừng học mixed như một loại duy nhất; hãy xác định riêng thời gian của điều kiện và thời gian của kết quả.",
        ),
      ],
    },
  ),

  "conditional-alternatives": lesson(
    text(
      "Use unless, provided/providing that, as long as and in case to express more precise condition relationships.",
      "Dùng unless, provided/providing that, as long as và in case để diễn đạt quan hệ điều kiện chính xác hơn.",
    ),
    {
      aliases: ["unless", "provided that", "as long as", "in case"],
      forms: [
        form(text("Unless", "Unless"), "unless + positive clause = if ... not", "I won't go unless you come with me."),
        form(
          text("Provided / as long as", "Provided / as long as"),
          "provided (that) / as long as + condition",
          "You can borrow it as long as you're careful.",
        ),
      ],
      uses: [
        use(
          text("Negative condition", "Điều kiện phủ định"),
          text("Unless normally means if ... not.", "Unless thường có nghĩa if ... not."),
          "Unless we leave now, we'll be late.",
        ),
        use(
          text("Required condition", "Điều kiện bắt buộc"),
          text(
            "Provided/as long as emphasizes that the condition must be met.",
            "Provided/as long as nhấn mạnh điều kiện phải được đáp ứng.",
          ),
          "You can stay provided that you keep quiet.",
        ),
      ],
      mistakes: [
        mistake(
          "Unless you don't hurry, we'll be late.",
          "Unless you hurry, we'll be late.",
          text(
            "Unless already contains a negative condition, so avoid an extra not in the normal pattern.",
            "Unless đã mang nghĩa điều kiện phủ định nên thường không thêm not nữa.",
          ),
        ),
      ],
    },
  ),

  "wish-if-only": lesson(
    text(
      "Wish and if only describe a reality you want to be different: use past form for now, past perfect for the past, and would for desired change in behaviour.",
      "Wish và if only diễn tả thực tế bạn muốn khác đi: dùng dạng quá khứ cho hiện tại, past perfect cho quá khứ và would cho thay đổi hành vi mong muốn.",
    ),
    {
      aliases: ["wish past", "wish had", "wish would", "if only"],
      forms: [
        form(text("Present wish", "Ước ở hiện tại"), "wish + past simple", "I wish I knew the answer."),
        form(text("Past regret", "Tiếc nuối quá khứ"), "wish + past perfect", "I wish I had studied harder."),
        form(text("Desired change", "Mong muốn thay đổi"), "wish + would + V1", "I wish he would stop shouting."),
      ],
      uses: [
        use(
          text("Unreal present", "Hiện tại trái thực tế"),
          text(
            "The past form marks distance from present reality.",
            "Dạng quá khứ đánh dấu khoảng cách với thực tế hiện tại.",
          ),
          "I wish I lived closer. (= I don't live close.)",
        ),
        use(
          text("Past regret", "Tiếc nuối quá khứ"),
          text(
            "Past perfect imagines a different completed past.",
            "Past perfect tưởng tượng một quá khứ đã hoàn tất theo cách khác.",
          ),
          "If only we'd left earlier.",
        ),
        use(
          text("Annoying behaviour / change", "Hành vi gây khó chịu / mong thay đổi"),
          text(
            "Wish + would often asks for another person or situation to change.",
            "Wish + would thường mong người khác hoặc tình huống thay đổi.",
          ),
          "I wish the neighbours would be quieter.",
        ),
      ],
      comparisons: [
        compare(
          text("Wish + past vs wish + had", "Wish + past và wish + had"),
          {
            label: "wish + past",
            example: "I wish I had more time.",
            meaning: text("Present reality is different.", "Thực tế hiện tại khác điều mong muốn."),
          },
          {
            label: "wish + past perfect",
            example: "I wish I had had more time yesterday.",
            meaning: text("Regret about a finished past.", "Tiếc nuối về quá khứ đã kết thúc."),
          },
          text(
            "First locate the regret in time; then choose the form.",
            "Trước hết xác định điều tiếc nuối nằm ở thời điểm nào, sau đó chọn cấu trúc.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "I wish I would know the answer.",
          "I wish I knew the answer.",
          text(
            "For an unreal present state, use the past form rather than would.",
            "Với trạng thái hiện tại trái thực tế, dùng dạng quá khứ thay vì would.",
          ),
        ),
      ],
      quickCheck: quickCheck(
        text(
          "I didn't take the job. I wish I ___ it. (take)",
          "Tôi đã không nhận công việc đó. Tôi ước mình ___ nó. (take)",
        ),
        "had taken",
        text("This is regret about a finished past decision.", "Đây là tiếc nuối về quyết định quá khứ đã kết thúc."),
      ),
    },
  ),

  "would-rather-time": lesson(
    text(
      "Would rather expresses preference; it's time can express that something should already happen. A past form is used when the subject changes or the desired action is overdue.",
      "Would rather diễn tả sự ưu tiên; it's time có thể nói việc gì đó đáng lẽ nên xảy ra rồi. Dạng quá khứ được dùng khi đổi chủ ngữ hoặc hành động đã đến lúc phải làm.",
    ),
    {
      aliases: ["would rather", "it's time", "rather you did"],
      forms: [
        form(text("Same subject", "Cùng chủ ngữ"), "S + would rather + V1", "I'd rather stay home."),
        form(
          text("Different subject", "Khác chủ ngữ"),
          "S + would rather + person + past simple",
          "I'd rather you came tomorrow.",
        ),
        form(text("It's time", "It's time"), "It's time + S + past simple", "It's time we went home."),
      ],
      mistakes: [
        mistake(
          "I'd rather to stay home.",
          "I'd rather stay home.",
          text(
            "Would rather is followed by the bare infinitive when the subject is the same.",
            "Would rather đi với bare infinitive khi cùng chủ ngữ.",
          ),
        ),
      ],
    },
  ),

  "inverted-conditionals": lesson(
    text(
      "Formal conditionals can omit if by inverting had, were or should before the subject.",
      "Câu điều kiện trang trọng có thể bỏ if bằng cách đảo had, were hoặc should lên trước chủ ngữ.",
    ),
    {
      aliases: ["had I known", "were I", "should you"],
      forms: [
        form(text("Third conditional", "Điều kiện loại 3"), "Had + S + V3, ...", "Had I known, I would have called."),
        form(text("Second conditional", "Điều kiện loại 2"), "Were + S + ..., ...", "Were I you, I would wait."),
        form(
          text("Formal possibility", "Khả năng trang trọng"),
          "Should + S + V1, ...",
          "Should you need help, call this number.",
        ),
      ],
      notes: [
        text(
          "This is mainly formal written or careful spoken English; the meaning is usually the same as the corresponding if-clause.",
          "Cấu trúc này chủ yếu dùng trong văn viết trang trọng hoặc lời nói cẩn trọng; nghĩa thường giống mệnh đề if tương ứng.",
        ),
      ],
    },
  ),

  "passive-basics": lesson(
    text(
      "The passive shifts attention from the doer to the receiver or result of an action.",
      "Câu bị động chuyển trọng tâm từ người thực hiện sang đối tượng nhận hành động hoặc kết quả.",
    ),
    {
      aliases: ["be v3", "passive voice", "active passive"],
      forms: [
        form(
          text("Core pattern", "Công thức cốt lõi"),
          "subject + be + V3 (+ by + agent)",
          "The report was written by Mai.",
        ),
        form(
          text("Transformation", "Chuyển đổi"),
          "active object → passive subject",
          "The company released the product. → The product was released by the company.",
        ),
      ],
      uses: [
        use(
          text("Agent unknown/unimportant", "Không biết/không cần người thực hiện"),
          text(
            "Use passive when the action or result matters more than who did it.",
            "Dùng bị động khi hành động/kết quả quan trọng hơn người thực hiện.",
          ),
          "My bike was stolen last night.",
        ),
        use(
          text("Formal/process focus", "Tập trung vào quy trình"),
          text(
            "Common in reports, procedures and technical description.",
            "Phổ biến trong báo cáo, quy trình và mô tả kỹ thuật.",
          ),
          "The samples are stored at -20°C.",
        ),
      ],
      mistakes: [
        mistake(
          "The report written yesterday.",
          "The report was written yesterday.",
          text("A finite passive needs a form of be plus V3.", "Bị động hữu hạn cần một dạng của be + V3."),
        ),
      ],
      quickCheck: quickCheck(
        text("Change to passive: Someone stole my laptop.", "Đổi sang bị động: Someone stole my laptop."),
        "My laptop was stolen.",
        text(
          "Move the active object to subject position and use past be + V3.",
          "Đưa tân ngữ chủ động lên vị trí chủ ngữ và dùng be quá khứ + V3.",
        ),
      ),
    },
  ),

  "passive-tenses": lesson(
    text(
      "Keep the tense on be; the main verb stays in the past participle form.",
      "Giữ thì trên động từ be; động từ chính luôn ở dạng past participle.",
    ),
    {
      aliases: ["is written", "was written", "has been written", "will be written"],
      forms: [
        form(text("Present simple", "Hiện tại đơn"), "am/is/are + V3", "The data is checked daily."),
        form(text("Past simple", "Quá khứ đơn"), "was/were + V3", "The data was checked yesterday."),
        form(text("Present perfect", "Hiện tại hoàn thành"), "have/has been + V3", "The data has been checked."),
        form(text("Future", "Tương lai"), "will be + V3", "The data will be checked tomorrow."),
        form(text("Modal", "Modal"), "modal + be + V3", "The data must be checked."),
      ],
      notes: [
        text(
          "Continuous passive forms are possible (is being done / was being done), but use them only when the ongoing process matters.",
          "Bị động tiếp diễn có thể dùng (is being done / was being done), nhưng chỉ dùng khi quá trình đang diễn ra là trọng tâm.",
        ),
      ],
    },
  ),

  "have-get-done": lesson(
    text(
      "Have/get something done means you arrange for another person to perform a service or an event affects you.",
      "Have/get something done nghĩa là bạn sắp xếp để người khác thực hiện dịch vụ, hoặc một sự việc xảy đến với bạn.",
    ),
    {
      aliases: ["have something done", "get something done", "causative service"],
      forms: [
        form(
          text("Arrange a service", "Sắp xếp dịch vụ"),
          "S + have/get + object + V3",
          "I'm having my phone repaired.",
        ),
        form(
          text("Completed service", "Dịch vụ đã hoàn tất"),
          "S + had/got + object + V3",
          "We had the roof replaced last year.",
        ),
      ],
      uses: [
        use(
          text("Service by someone else", "Dịch vụ do người khác làm"),
          text(
            "The subject arranges the action but does not perform it personally.",
            "Chủ ngữ sắp xếp hành động nhưng không tự thực hiện.",
          ),
          "She gets her hair cut every six weeks.",
        ),
        use(
          text("Unpleasant event", "Sự việc không mong muốn"),
          text(
            "The same structure can describe something that happened to the subject.",
            "Cấu trúc này cũng có thể mô tả sự việc xảy đến với chủ ngữ.",
          ),
          "He had his wallet stolen.",
        ),
      ],
      mistakes: [
        mistake(
          "I cut my hair at the salon yesterday. (meaning: a stylist did it)",
          "I had my hair cut at the salon yesterday.",
          text(
            "Use have/get + object + V3 when another person performs the service.",
            "Dùng have/get + object + V3 khi người khác thực hiện dịch vụ.",
          ),
        ),
      ],
    },
  ),

  "causative-verbs": lesson(
    text(
      "Make, let, have and get all cause another action, but they take different complements and express different relationships.",
      "Make, let, have và get đều khiến một hành động khác xảy ra, nhưng đi với bổ ngữ khác nhau và thể hiện quan hệ khác nhau.",
    ),
    {
      aliases: ["make someone do", "let someone do", "get someone to do", "have someone do"],
      forms: [
        form(text("Make", "Make"), "make + person + V1", "They made us wait."),
        form(text("Let", "Let"), "let + person + V1", "She let me leave early."),
        form(text("Have", "Have"), "have + person + V1", "I'll have Alex call you."),
        form(text("Get", "Get"), "get + person + to + V1", "We got him to agree."),
      ],
      comparisons: [
        compare(
          text("Make vs let", "Make và let"),
          { label: "make", example: "She made me stay.", meaning: text("Force/cause.", "Ép/khiến.") },
          { label: "let", example: "She let me stay.", meaning: text("Allow.", "Cho phép.") },
          text(
            "The same bare-infinitive shape can express opposite relationships: force vs permission.",
            "Cùng dạng bare infinitive nhưng quan hệ có thể trái ngược: ép buộc và cho phép.",
          ),
        ),
      ],
    },
  ),

  "reported-statements": lesson(
    text(
      "Reported statements retell someone's message from a new viewpoint, often changing pronouns, time references and tense.",
      "Câu tường thuật kể lại lời của ai đó từ góc nhìn mới, thường thay đổi đại từ, mốc thời gian và thì.",
    ),
    {
      aliases: ["said that", "direct indirect speech"],
      forms: [
        form(
          text("Direct → reported", "Trực tiếp → tường thuật"),
          "say (that) + clause",
          "“I am tired.” → She said (that) she was tired.",
        ),
        form(text("Tell", "Tell"), "tell + person + (that) + clause", "She told me that she was tired."),
      ],
      uses: [
        use(
          text("Shift viewpoint", "Đổi góc nhìn"),
          text(
            "Adjust words only when the reporting context requires it.",
            "Chỉ thay đổi từ ngữ khi bối cảnh tường thuật yêu cầu.",
          ),
          "“I'll call you tomorrow.” → He said he'd call me the next day.",
        ),
      ],
      mistakes: [
        mistake(
          "She said me that she was tired.",
          "She told me that she was tired. / She said that she was tired.",
          text(
            "Tell normally takes a person object; say normally does not take that object directly.",
            "Tell thường đi với tân ngữ chỉ người; say thường không nhận trực tiếp tân ngữ đó.",
          ),
        ),
      ],
    },
  ),

  "reported-questions": lesson(
    text(
      "Reported questions become embedded clauses: keep the question word, but use statement word order and no question mark inside the clause.",
      "Câu hỏi tường thuật trở thành mệnh đề nhúng: giữ từ để hỏi nhưng dùng trật tự câu khẳng định, không đảo trợ động từ trong mệnh đề.",
    ),
    {
      aliases: ["asked if", "asked where", "reported question word order"],
      forms: [
        form(
          text("Wh-question", "Câu hỏi Wh-"),
          "ask + wh-word + subject + verb",
          "“Where do you live?” → She asked where I lived.",
        ),
        form(
          text("Yes/no question", "Câu hỏi yes/no"),
          "ask + if/whether + subject + verb",
          "“Are you ready?” → He asked if I was ready.",
        ),
      ],
      mistakes: [
        mistake(
          "She asked where did I live.",
          "She asked where I lived.",
          text(
            "Reported questions use statement word order, not direct-question inversion.",
            "Câu hỏi tường thuật dùng trật tự câu khẳng định, không đảo như câu hỏi trực tiếp.",
          ),
        ),
      ],
    },
  ),

  "reported-commands": lesson(
    text(
      "Report commands and requests with tell/ask + person + to-infinitive; use not to for negative commands.",
      "Tường thuật mệnh lệnh và yêu cầu bằng tell/ask + người + to-infinitive; dùng not to cho mệnh lệnh phủ định.",
    ),
    {
      aliases: ["told me to", "asked me to", "reported command"],
      forms: [
        form(text("Command", "Mệnh lệnh"), "tell + person + to + V1", "“Sit down.” → She told me to sit down."),
        form(text("Request", "Yêu cầu"), "ask + person + to + V1", "“Please wait.” → He asked us to wait."),
        form(
          text("Negative", "Phủ định"),
          "tell/ask + person + not to + V1",
          "“Don't touch it.” → She told me not to touch it.",
        ),
      ],
      mistakes: [
        mistake(
          "She told to me wait.",
          "She told me to wait.",
          text(
            "Tell takes the person directly, followed by to-infinitive.",
            "Tell nhận trực tiếp tân ngữ chỉ người rồi đến to-infinitive.",
          ),
        ),
      ],
    },
  ),

  backshift: lesson(
    text(
      "Backshift moves the original tense one step back when reporting from a past viewpoint, but it is not automatic when the information remains current.",
      "Backshift lùi thì của lời nói gốc khi tường thuật từ góc nhìn quá khứ, nhưng không phải lúc nào cũng bắt buộc nếu thông tin vẫn còn đúng.",
    ),
    {
      aliases: ["am was", "will would", "can could", "tense backshift"],
      forms: [
        form(
          text("Common shifts", "Các chuyển đổi thường gặp"),
          "present → past · present perfect → past perfect · will → would · can → could",
          "“I have finished.” → She said she had finished.",
        ),
        form(
          text("Time words", "Từ chỉ thời gian"),
          "today → that day · tomorrow → the next day · yesterday → the day before",
          "“I'll finish tomorrow.” → He said he'd finish the next day.",
        ),
      ],
      notes: [
        text(
          "If the reported fact is still true, speakers often keep the original tense: The teacher said water boils at 100°C.",
          "Nếu thông tin vẫn đúng, người nói thường giữ thì gốc: The teacher said water boils at 100°C.",
        ),
      ],
    },
  ),

  "can-could": lesson(
    text(
      "Can and could cover ability, possibility, permission and requests; could often adds past time, distance or politeness.",
      "Can và could diễn tả khả năng, khả năng xảy ra, xin phép và yêu cầu; could thường thêm sắc thái quá khứ, xa thực tế hoặc lịch sự.",
    ),
    {
      aliases: ["can could ability permission request"],
      forms: [
        form(text("Core modal pattern", "Công thức modal"), "S + can/could + V1", "She can swim."),
        form(negative, "S + cannot/can't/couldn't + V1", "I can't hear you."),
        form(question, "Can/Could + S + V1?", "Could you open the window?"),
      ],
      uses: [
        use(
          text("Ability", "Khả năng"),
          text(
            "Can for present/general ability; could often for past general ability.",
            "Can cho khả năng hiện tại/chung; could thường cho khả năng chung trong quá khứ.",
          ),
          "I could read when I was four.",
        ),
        use(
          text("Request", "Yêu cầu"),
          text(
            "Could often sounds less direct and more polite than can.",
            "Could thường ít trực tiếp và lịch sự hơn can.",
          ),
          "Could you help me for a moment?",
        ),
      ],
      mistakes: [
        mistake(
          "She can to swim.",
          "She can swim.",
          text(
            "Core modal verbs are followed by the bare infinitive, without to.",
            "Modal verb cốt lõi đi với bare infinitive, không có to.",
          ),
        ),
      ],
    },
  ),

  "may-might": lesson(
    text(
      "May and might express possibility; might often sounds more tentative. May is also used for formal permission.",
      "May và might diễn tả khả năng; might thường mang sắc thái dè dặt hơn. May cũng dùng để xin/cho phép trang trọng.",
    ),
    {
      aliases: ["may might possibility", "formal permission"],
      forms: [
        form(text("Possibility", "Khả năng"), "S + may/might + V1", "It might rain later."),
        form(negative, "S + may/might not + V1", "She may not come."),
        form(text("Permission", "Xin phép"), "May + S + V1?", "May I come in?"),
      ],
      comparisons: [
        compare(
          text("May/might vs must", "May/might và must"),
          {
            label: "may/might",
            example: "She might be at home.",
            meaning: text("Possible, uncertain.", "Có thể, chưa chắc."),
          },
          {
            label: "must",
            example: "She must be at home.",
            meaning: text("Strong logical conclusion.", "Suy luận logic rất chắc."),
          },
          text(
            "The modal communicates the speaker's confidence, not a mathematical probability.",
            "Modal thể hiện mức độ chắc chắn của người nói, không phải xác suất toán học.",
          ),
        ),
      ],
    },
  ),

  "must-have-to": lesson(
    text(
      "Must and have to both express necessity, but their negatives are very different: mustn't means prohibition; don't have to means no necessity.",
      "Must và have to đều diễn tả sự cần thiết, nhưng dạng phủ định rất khác: mustn't là cấm; don't have to là không cần thiết.",
    ),
    {
      aliases: ["must have to obligation", "mustn't don't have to"],
      forms: [
        form(text("Must", "Must"), "S + must + V1", "You must wear a helmet."),
        form(text("Have to", "Have to"), "S + have/has to + V1", "I have to leave at six."),
        form(
          text("No necessity", "Không cần thiết"),
          "S + don't/doesn't have to + V1",
          "You don't have to come early.",
        ),
        form(text("Prohibition", "Cấm"), "S + mustn't + V1", "You mustn't smoke here."),
      ],
      comparisons: [
        compare(
          text("Mustn't vs don't have to", "Mustn't và don't have to"),
          { label: "mustn't", example: "You mustn't park here.", meaning: text("It is prohibited.", "Bị cấm.") },
          {
            label: "don't have to",
            example: "You don't have to drive.",
            meaning: text("It is optional / unnecessary.", "Không bắt buộc / không cần."),
          },
          text(
            "This contrast changes the meaning completely, so learn the negative forms as separate ideas.",
            "Sự đối lập này làm nghĩa thay đổi hoàn toàn, nên hãy học hai dạng phủ định như hai ý riêng.",
          ),
        ),
      ],
      mistakes: [
        mistake(
          "You mustn't come if you're busy. (meaning: it isn't necessary)",
          "You don't have to come if you're busy.",
          text(
            "Use don't have to for absence of necessity; mustn't means you are not allowed.",
            "Dùng don't have to khi không cần thiết; mustn't nghĩa là không được phép.",
          ),
        ),
      ],
    },
  ),

  "should-ought-to": lesson(
    text(
      "Should and ought to express advice, expectation or mild obligation; should is much more common in everyday English.",
      "Should và ought to diễn tả lời khuyên, kỳ vọng hoặc nghĩa vụ nhẹ; should phổ biến hơn nhiều trong tiếng Anh hằng ngày.",
    ),
    {
      aliases: ["should advice", "ought to"],
      forms: [
        form(text("Advice", "Lời khuyên"), "S + should + V1", "You should get some rest."),
        form(negative, "S + shouldn't + V1", "You shouldn't skip breakfast."),
        form(text("Ought to", "Ought to"), "S + ought to + V1", "We ought to leave soon."),
      ],
      uses: [
        use(
          text("Advice", "Lời khuyên"),
          text("Recommend a sensible action.", "Khuyên một hành động hợp lý."),
          "You should back up your files.",
        ),
        use(
          text("Expectation", "Kỳ vọng"),
          text("Say what is expected to be true or happen.", "Nói điều được kỳ vọng là đúng hoặc sẽ xảy ra."),
          "The train should arrive soon.",
        ),
      ],
    },
  ),

  "modal-deduction": lesson(
    text(
      "Use modals of deduction to show how certain you are about a conclusion based on evidence.",
      "Dùng modal suy đoán để thể hiện mức độ chắc chắn của kết luận dựa trên bằng chứng.",
    ),
    {
      aliases: ["must be might be can't be deduction certainty"],
      forms: [
        form(
          text("Strong positive conclusion", "Kết luận dương rất chắc"),
          "must + V1/be",
          "The lights are on. She must be home.",
        ),
        form(text("Possibility", "Khả năng"), "may/might/could + V1/be", "He might be in a meeting."),
        form(text("Strong negative conclusion", "Kết luận phủ định rất chắc"), "can't + V1/be", "That can't be right."),
      ],
      uses: [
        use(
          text("Evidence → conclusion", "Bằng chứng → kết luận"),
          text(
            "Choose the modal according to your confidence in the conclusion.",
            "Chọn modal theo mức độ chắc chắn của kết luận.",
          ),
          "They've been travelling all day. They must be tired.",
        ),
      ],
      comparisons: [
        compare(
          text("Must vs have to", "Must và have to"),
          { label: "must be", example: "She must be busy.", meaning: text("Logical deduction.", "Suy luận logic.") },
          {
            label: "has to",
            example: "She has to work.",
            meaning: text("Necessity/obligation.", "Sự cần thiết/nghĩa vụ."),
          },
          text(
            "The same word must can express obligation or deduction; context determines the meaning.",
            "Cùng từ must có thể diễn tả nghĩa vụ hoặc suy luận; ngữ cảnh quyết định nghĩa.",
          ),
        ),
      ],
    },
  ),

  "modal-perfects": lesson(
    text(
      "Modal + have + V3 evaluates a past event from the present: deduction, possibility, criticism, regret or missed obligation.",
      "Modal + have + V3 đánh giá một sự việc quá khứ từ hiện tại: suy luận, khả năng, phê bình, tiếc nuối hoặc nghĩa vụ đã bỏ lỡ.",
    ),
    {
      aliases: ["must have v3", "might have v3", "should have v3", "could have v3"],
      forms: [
        form(text("Strong deduction", "Suy luận rất chắc"), "must have + V3", "She must have forgotten."),
        form(text("Possibility", "Khả năng"), "may/might/could have + V3", "They might have taken the wrong train."),
        form(text("Regret / criticism", "Tiếc nuối / phê bình"), "should have + V3", "I should have called you."),
        form(
          text("Impossible past conclusion", "Kết luận quá khứ không thể"),
          "can't/couldn't have + V3",
          "He can't have seen us.",
        ),
      ],
      mistakes: [
        mistake(
          "You should had called.",
          "You should have called.",
          text("After a modal, use have + V3, not had + V3.", "Sau modal dùng have + V3, không dùng had + V3."),
        ),
      ],
    },
  ),

  "to-infinitive": lesson(
    text(
      "The to-infinitive appears after many verbs, adjectives and nouns, and to express purpose.",
      "To-infinitive xuất hiện sau nhiều động từ, tính từ, danh từ và để diễn tả mục đích.",
    ),
    {
      aliases: ["to infinitive", "want to", "decide to", "purpose to"],
      forms: [
        form(text("After selected verbs", "Sau một số động từ"), "verb + to + V1", "We decided to leave."),
        form(text("Purpose", "Mục đích"), "to + V1", "I called to ask a question."),
        form(text("After adjective", "Sau tính từ"), "adjective + to + V1", "It's difficult to explain."),
      ],
      uses: [
        use(
          text("Common verb pattern", "Mẫu động từ phổ biến"),
          text(
            "Common verbs include want, decide, hope, plan, promise, need and learn.",
            "Các động từ phổ biến gồm want, decide, hope, plan, promise, need và learn.",
          ),
          "She hopes to study abroad.",
        ),
      ],
      mistakes: [
        mistake(
          "I enjoy to read.",
          "I enjoy reading.",
          text("Enjoy selects a gerund, not a to-infinitive.", "Enjoy đi với gerund, không đi với to-infinitive."),
        ),
      ],
    },
  ),

  gerunds: lesson(
    text(
      "The gerund (-ing form) can act like a noun and is required after prepositions and many common verbs.",
      "Gerund (dạng -ing) có thể hoạt động như danh từ và bắt buộc sau giới từ cũng như nhiều động từ thông dụng.",
    ),
    {
      aliases: ["gerund ing", "enjoy doing", "after preposition ing"],
      forms: [
        form(text("After selected verbs", "Sau một số động từ"), "verb + V-ing", "I enjoy reading."),
        form(text("After preposition", "Sau giới từ"), "preposition + V-ing", "She's interested in learning Korean."),
        form(text("As subject", "Làm chủ ngữ"), "V-ing + ...", "Swimming is good exercise."),
      ],
      uses: [
        use(
          text("Common verb pattern", "Mẫu động từ phổ biến"),
          text(
            "Common gerund-taking verbs include enjoy, avoid, consider, finish, mind and suggest.",
            "Các động từ thường đi với gerund gồm enjoy, avoid, consider, finish, mind và suggest.",
          ),
          "They avoided talking about money.",
        ),
      ],
      mistakes: [
        mistake(
          "I'm interested in learn English.",
          "I'm interested in learning English.",
          text(
            "A verb after a preposition normally takes the -ing form.",
            "Động từ sau giới từ thường dùng dạng -ing.",
          ),
        ),
      ],
    },
  ),

  "verb-patterns": lesson(
    text(
      "Some verbs select to-infinitive, some select gerund, and a small but important set can take both with a change in meaning.",
      "Một số động từ chọn to-infinitive, một số chọn gerund, và một nhóm nhỏ nhưng quan trọng dùng được cả hai với nghĩa thay đổi.",
    ),
    {
      aliases: ["stop doing stop to do", "remember doing remember to do", "verb pattern"],
      forms: [
        form(
          text("Verb + to-infinitive", "Động từ + to-infinitive"),
          "want / decide / hope / plan + to + V1",
          "We decided to wait.",
        ),
        form(
          text("Verb + gerund", "Động từ + gerund"),
          "enjoy / avoid / consider / finish + V-ing",
          "She avoided answering.",
        ),
        form(
          text("Meaning changes", "Thay đổi nghĩa"),
          "remember / stop / try + V-ing or to + V1",
          "I stopped smoking. ≠ I stopped to smoke.",
        ),
      ],
      comparisons: [
        compare(
          text("Remember doing vs remember to do", "Remember doing và remember to do"),
          {
            label: "remember doing",
            example: "I remember meeting her.",
            meaning: text("Memory of a past event.", "Nhớ về một sự kiện đã xảy ra."),
          },
          {
            label: "remember to do",
            example: "Remember to call her.",
            meaning: text("Do not forget a necessary action.", "Đừng quên thực hiện một hành động cần làm."),
          },
          text(
            "The complement changes the time relationship and therefore the meaning.",
            "Bổ ngữ làm thay đổi quan hệ thời gian và vì vậy thay đổi nghĩa.",
          ),
        ),
        compare(
          text("Stop doing vs stop to do", "Stop doing và stop to do"),
          {
            label: "stop doing",
            example: "He stopped smoking.",
            meaning: text("End the activity.", "Dừng hẳn hoạt động."),
          },
          {
            label: "stop to do",
            example: "He stopped to smoke.",
            meaning: text(
              "Stop another activity in order to do this one.",
              "Dừng một hoạt động khác để thực hiện hoạt động này.",
            ),
          },
          text(
            "Treat these as separate lexical patterns, not interchangeable grammar variants.",
            "Hãy học chúng như các mẫu từ vựng-ngữ pháp riêng, không phải hai biến thể thay thế nhau.",
          ),
        ),
      ],
    },
  ),

  "bare-infinitive": lesson(
    text(
      "The bare infinitive is the base verb without to, used after modal verbs and selected causative/perception patterns.",
      "Bare infinitive là động từ nguyên mẫu không có to, dùng sau modal verb và một số cấu trúc causative/perception.",
    ),
    {
      aliases: ["bare infinitive", "modal v1", "make someone do", "let someone do"],
      forms: [
        form(text("After modal", "Sau modal"), "modal + V1", "You should leave."),
        form(text("After make/let", "Sau make/let"), "make/let + person + V1", "They made us wait."),
        form(text("Perception", "Động từ giác quan"), "see/hear + object + V1", "I saw him cross the road."),
      ],
      mistakes: [
        mistake(
          "She can to drive.",
          "She can drive.",
          text("Do not add to after a core modal verb.", "Không thêm to sau modal verb cốt lõi."),
        ),
      ],
    },
  ),

  "be-do-have": lesson(
    text(
      "Be, do and have are the core auxiliary system: they carry tense, build questions and negatives, and combine with participles to create aspect and voice.",
      "Be, do và have là hệ trợ động từ cốt lõi: chúng mang thì, tạo câu hỏi/phủ định và kết hợp với participle để tạo aspect và voice.",
    ),
    {
      aliases: ["be do have auxiliary", "do support", "have v3", "be ing"],
      forms: [
        form(text("Be", "Be"), "be + V-ing / V3", "She is working. / It was built."),
        form(text("Do", "Do"), "do/does/did + V1", "Do you agree? / I don't know."),
        form(text("Have", "Have"), "have/has/had + V3", "They have finished."),
      ],
      uses: [
        use(
          text("Build grammar around the main verb", "Xây cấu trúc quanh động từ chính"),
          text(
            "The auxiliary carries tense or polarity while the lexical verb keeps the form required by the construction.",
            "Trợ động từ mang thì hoặc tính khẳng định/phủ định, còn động từ chính giữ dạng mà cấu trúc yêu cầu.",
          ),
          "Did she leave? / She has left. / She is leaving.",
        ),
      ],
      mistakes: [
        mistake(
          "Does she likes it?",
          "Does she like it?",
          text("After do-support, the main verb returns to V1.", "Sau do-support, động từ chính trở về V1."),
        ),
      ],
    },
  ),

  "will-would-modal": lesson(
    text(
      "Will and would are modal verbs whose meaning changes with context: prediction/willingness, polite distance, hypothetical result and repeated past behaviour.",
      "Will và would là modal có nghĩa thay đổi theo ngữ cảnh: dự đoán/sẵn lòng, khoảng cách lịch sự, kết quả giả định và hành vi lặp lại trong quá khứ.",
    ),
    {
      aliases: ["will would modal", "would you", "would hypothetical"],
      forms: [
        form(text("Will", "Will"), "will + V1", "I'll help you."),
        form(text("Polite would", "Would lịch sự"), "would + V1", "Would you open the window?"),
        form(text("Hypothetical result", "Kết quả giả định"), "would + V1", "I would travel more if I had time."),
      ],
      uses: [
        use(
          text("Willingness / prediction", "Sẵn lòng / dự đoán"),
          text(
            "Will can volunteer an action or state a neutral future expectation.",
            "Will có thể thể hiện sự sẵn lòng hoặc kỳ vọng tương lai trung tính.",
          ),
          "I'll carry that for you.",
        ),
        use(
          text("Distance and hypothesis", "Khoảng cách và giả định"),
          text(
            "Would makes requests less direct and marks results as hypothetical.",
            "Would làm yêu cầu bớt trực tiếp và đánh dấu kết quả là giả định.",
          ),
          "I'd choose the smaller one.",
        ),
      ],
    },
  ),

  "need-dare": lesson(
    text(
      "Need and dare can behave as ordinary lexical verbs, while need (and more rarely dare) can also use modal-like patterns in negatives and questions.",
      "Need và dare có thể hoạt động như động từ thường; need (và hiếm hơn là dare) cũng có mẫu giống modal trong câu phủ định và nghi vấn.",
    ),
    {
      aliases: ["needn't", "need to", "dare not"],
      forms: [
        form(text("Lexical need", "Need dạng động từ thường"), "need to + V1", "We need to leave."),
        form(text("Modal-like need", "Need dạng giống modal"), "needn't + V1", "You needn't wait."),
        form(text("Dare", "Dare"), "dare (to) + V1 / dare not + V1", "He didn't dare to ask."),
      ],
      comparisons: [
        compare(
          text("Needn't vs don't need to", "Needn't và don't need to"),
          { label: "needn't", example: "You needn't come early.", meaning: text("No necessity.", "Không cần thiết.") },
          {
            label: "don't need to",
            example: "You don't need to come early.",
            meaning: text(
              "Same core meaning, more regular lexical pattern.",
              "Cùng nghĩa cốt lõi, mẫu động từ thường hơn.",
            ),
          },
          text(
            "Both are common for absence of necessity; the lexical pattern is structurally more regular.",
            "Cả hai đều dùng để nói không cần thiết; mẫu lexical có cấu trúc đều đặn hơn.",
          ),
        ),
      ],
    },
  ),

  "present-participles": lesson(
    text(
      "The present participle (-ing) presents an action as active, unfolding or simultaneous and can modify nouns or reduce clauses.",
      "Present participle (-ing) trình bày hành động như đang diễn ra/chủ động/đồng thời và có thể bổ nghĩa danh từ hoặc rút gọn mệnh đề.",
    ),
    {
      aliases: ["present participle", "ing clause", "walking down"],
      forms: [
        form(
          text("Modifier", "Bổ nghĩa"),
          "V-ing + noun / noun + V-ing phrase",
          "The woman standing by the door is my manager.",
        ),
        form(
          text("Participle clause", "Mệnh đề participle"),
          "V-ing..., main clause",
          "Walking home, I called my sister.",
        ),
      ],
      uses: [
        use(
          text("Active or simultaneous relation", "Quan hệ chủ động hoặc đồng thời"),
          text(
            "The understood subject of the participle should normally match the subject it relates to.",
            "Chủ ngữ được hiểu của participle thường phải trùng với chủ ngữ mà nó liên hệ.",
          ),
          "Knowing the answer, she raised her hand.",
        ),
      ],
      mistakes: [
        mistake(
          "Driving to work, the rain started.",
          "Driving to work, I saw the rain start.",
          text(
            "Avoid a dangling participle: the understood doer of driving must be the main-clause subject.",
            "Tránh dangling participle: chủ thể được hiểu của driving phải là chủ ngữ mệnh đề chính.",
          ),
        ),
      ],
    },
  ),

  "past-participles": lesson(
    text(
      "The past participle (V3) often carries a passive or completed meaning and appears in perfect, passive and reduced-clause structures.",
      "Past participle (V3) thường mang nghĩa bị động hoặc hoàn tất và xuất hiện trong perfect, passive và mệnh đề rút gọn.",
    ),
    {
      aliases: ["past participle v3", "broken window", "given enough time"],
      forms: [
        form(
          text("Modifier", "Bổ nghĩa"),
          "V3 + noun / noun + V3 phrase",
          "a broken window / the data collected yesterday",
        ),
        form(text("Reduced clause", "Mệnh đề rút gọn"), "V3..., main clause", "Given enough time, we can solve it."),
        form(text("Perfect / passive", "Perfect / bị động"), "have + V3 / be + V3", "has finished / was built"),
      ],
      comparisons: [
        compare(
          text("-ing vs V3 participle", "Participle -ing và V3"),
          {
            label: "-ing",
            example: "the people waiting outside",
            meaning: text("Active/in-progress relation.", "Quan hệ chủ động/đang diễn ra."),
          },
          {
            label: "V3",
            example: "the people invited yesterday",
            meaning: text("Passive/completed relation.", "Quan hệ bị động/đã hoàn tất."),
          },
          text(
            "Ask whether the noun performs the action (-ing) or receives/is affected by it (often V3).",
            "Hỏi xem danh từ thực hiện hành động (-ing) hay nhận/bị tác động bởi hành động đó (thường V3).",
          ),
        ),
      ],
    },
  ),

  "perfect-infinitive-gerund": lesson(
    text(
      "Perfect non-finite forms place their action before the time of the governing verb: to have + V3 or having + V3.",
      "Dạng non-finite hoàn thành đặt hành động xảy ra trước thời điểm của động từ chi phối: to have + V3 hoặc having + V3.",
    ),
    {
      aliases: ["to have v3", "having v3", "perfect infinitive", "perfect gerund"],
      forms: [
        form(text("Perfect infinitive", "Perfect infinitive"), "to have + V3", "She seems to have forgotten."),
        form(text("Perfect gerund", "Perfect gerund"), "having + V3", "He denied having taken the money."),
        form(
          text("Perfect participle", "Perfect participle"),
          "having + V3, ...",
          "Having finished the report, she went home.",
        ),
      ],
      uses: [
        use(
          text("Earlier non-finite event", "Sự việc non-finite xảy ra trước"),
          text(
            "Use a perfect non-finite form when the embedded action clearly precedes the main reference time.",
            "Dùng dạng non-finite hoàn thành khi hành động nhúng rõ ràng xảy ra trước mốc chính.",
          ),
          "They are believed to have left the country.",
        ),
      ],
    },
  ),

  "passive-two-objects": lesson(
    text(
      "With verbs such as give, send and tell, either the person or the thing can sometimes become the passive subject.",
      "Với động từ như give, send và tell, cả người nhận hoặc vật được chuyển có thể trở thành chủ ngữ bị động trong nhiều trường hợp.",
    ),
    {
      aliases: ["passive two objects", "was given", "was sent to"],
      forms: [
        form(text("Person as subject", "Người làm chủ ngữ"), "person + be + V3 + thing", "She was given a prize."),
        form(text("Thing as subject", "Vật làm chủ ngữ"), "thing + be + V3 + to + person", "A prize was given to her."),
      ],
      uses: [
        use(
          text("Choose the information focus", "Chọn trọng tâm thông tin"),
          text(
            "Make the element you want to talk about the passive subject.",
            "Đưa thành phần bạn muốn nói đến lên làm chủ ngữ bị động.",
          ),
          "We were sent the updated schedule.",
        ),
      ],
    },
  ),

  "reporting-passive": lesson(
    text(
      "Reporting passives create distance from the source and are common in news, formal reports and academic style.",
      "Bị động tường thuật tạo khoảng cách với nguồn thông tin và phổ biến trong tin tức, báo cáo trang trọng và học thuật.",
    ),
    {
      aliases: ["it is said that", "is believed to", "reporting passive"],
      forms: [
        form(
          text("Impersonal", "Vô nhân xưng"),
          "It + be + V3 + that-clause",
          "It is believed that the market will recover.",
        ),
        form(
          text("Subject raising", "Đưa chủ thể lên"),
          "subject + be + V3 + to-infinitive",
          "The market is believed to be recovering.",
        ),
        form(
          text("Earlier reported event", "Sự việc được tường thuật xảy ra trước"),
          "subject + be + V3 + to have + V3",
          "He is thought to have left.",
        ),
      ],
      comparisons: [
        compare(
          text("It is said that vs is said to", "It is said that và is said to"),
          {
            label: "It is said that",
            example: "It is said that she lives abroad.",
            meaning: text("Keeps a full that-clause.", "Giữ nguyên mệnh đề that đầy đủ."),
          },
          {
            label: "is said to",
            example: "She is said to live abroad.",
            meaning: text(
              "Makes the reported subject the sentence subject.",
              "Đưa chủ thể được tường thuật lên làm chủ ngữ câu.",
            ),
          },
          text(
            "Choose according to information focus; both distance the writer from direct responsibility for the claim.",
            "Chọn theo trọng tâm thông tin; cả hai đều tạo khoảng cách giữa người viết và mức độ chịu trách nhiệm trực tiếp cho thông tin.",
          ),
        ),
      ],
    },
  ),

  "reporting-verbs": lesson(
    text(
      "Reporting verbs package both the message and the speaker's attitude, and each verb selects its own complement pattern.",
      "Reporting verb gói cả nội dung lẫn thái độ của người nói, và mỗi động từ chọn một mẫu bổ ngữ riêng.",
    ),
    {
      aliases: ["admit doing", "deny doing", "suggest doing", "advise someone to"],
      forms: [
        form(
          text("Verb + gerund", "Động từ + gerund"),
          "admit / deny / suggest + V-ing",
          "She admitted making a mistake.",
        ),
        form(
          text("Verb + object + to-infinitive", "Động từ + tân ngữ + to-infinitive"),
          "advise / warn / remind + person + to + V1",
          "They advised us to wait.",
        ),
        form(
          text("Verb + that-clause", "Động từ + mệnh đề that"),
          "say / explain / insist + (that) clause",
          "He insisted that he was right.",
        ),
      ],
      mistakes: [
        mistake(
          "She suggested me to wait.",
          "She suggested waiting. / She suggested that I wait.",
          text(
            "Suggest does not normally take person + to-infinitive.",
            "Suggest thường không đi với person + to-infinitive.",
          ),
        ),
      ],
    },
  ),

  "reporting-distance": lesson(
    text(
      "Backshift is a viewpoint choice, not a mechanical rule: keep the original tense when the fact is still true, immediate or deliberately presented as current.",
      "Backshift là lựa chọn góc nhìn, không phải quy tắc máy móc: giữ thì gốc khi thông tin vẫn đúng, còn mang tính hiện tại hoặc người nói cố ý trình bày như hiện tại.",
    ),
    {
      aliases: ["no backshift", "reported speech still true", "reporting distance"],
      forms: [
        form(
          text("Current fact", "Sự thật vẫn đúng"),
          "said + present tense",
          "The teacher said water boils at 100°C.",
        ),
        form(text("Past viewpoint", "Góc nhìn quá khứ"), "said + backshifted tense", "She said she was tired."),
      ],
      uses: [
        use(
          text("Choose viewpoint", "Chọn góc nhìn"),
          text(
            "Backshift increases distance from the original situation; keeping tense can preserve current relevance or truth.",
            "Backshift tăng khoảng cách với tình huống gốc; giữ thì có thể duy trì tính hiện tại hoặc sự thật của thông tin.",
          ),
          "He said he works from home. (= this is still his current arrangement)",
        ),
      ],
    },
  ),
});

function completeDeepLessons(
  source: GrammarLessonMap,
  completions: Readonly<Record<string, GrammarLessonCompletion>>,
): GrammarLessonMap {
  return Object.freeze(
    Object.fromEntries(
      Object.entries(source).map(([id, base]) => {
        const patch = completions[id] || {};
        return [
          id,
          Object.freeze({
            ...base,
            uses: Object.freeze([...(base.uses || []), ...(patch.uses || [])]),
            comparisons: Object.freeze([...(base.comparisons || []), ...(patch.comparisons || [])]),
            mistakes: Object.freeze([...(base.mistakes || []), ...(patch.mistakes || [])]),
            quickCheck: base.quickCheck || patch.quickCheck || null,
          }),
        ];
      }),
    ),
  );
}

interface GrammarGroupGuideRow {
  readonly label: string;
  readonly cue: LocalizedText;
  readonly formula: string;
}

export interface GrammarGroupGuide {
  readonly title: LocalizedText;
  readonly copy: LocalizedText;
  readonly rows: readonly GrammarGroupGuideRow[];
}

const COMPLETED_DEEP_GRAMMAR_LESSONS: GrammarLessonMap = completeDeepLessons(
  DEEP_GRAMMAR_LESSONS,
  DEEP_GRAMMAR_COMPLETIONS,
);

export const GRAMMAR_LESSONS: GrammarLessonMap = Object.freeze({
  ...ESSENTIAL_GRAMMAR_LESSONS,
  ...STRUCTURE_GRAMMAR_LESSONS,
  ...ADVANCED_GRAMMAR_LESSONS,
  ...COMPLETED_DEEP_GRAMMAR_LESSONS,
});

export const GRAMMAR_GROUP_GUIDES: Readonly<Record<string, GrammarGroupGuide>> = Object.freeze({
  "sentence-basics": Object.freeze({
    title: text("Build the clause core before adding detail", "Dựng lõi mệnh đề trước khi thêm chi tiết"),
    copy: text(
      "English sentence control starts with the subject–finite verb relationship. Negatives and questions change the auxiliary layer; objects and complements stay attached to the verb pattern.",
      "Kiểm soát câu tiếng Anh bắt đầu từ quan hệ chủ ngữ–động từ chia thì. Phủ định và câu hỏi thay đổi lớp trợ động từ; tân ngữ và bổ ngữ vẫn gắn với mẫu động từ.",
    ),
    rows: Object.freeze([
      { label: "Statement", cue: text("neutral information", "thông tin trung tính"), formula: "S + V (+ O/C)" },
      {
        label: "Negative",
        cue: text("negate the finite auxiliary", "phủ định trợ động từ chia thì"),
        formula: "S + aux + not + V",
      },
      {
        label: "Yes/no question",
        cue: text("invert auxiliary and subject", "đảo trợ động từ và chủ ngữ"),
        formula: "Aux + S + V...?",
      },
      {
        label: "Wh-question",
        cue: text("ask for a missing role", "hỏi thành phần còn thiếu"),
        formula: "Wh + aux + S + V...?",
      },
    ]),
  }),
  "nouns-reference": Object.freeze({
    title: text(
      "Decide what the noun is, then how the listener can identify it",
      "Xác định loại danh từ, rồi cách người nghe nhận diện nó",
    ),
    copy: text(
      "Countability controls number and quantifiers; reference controls articles and pronouns. Build from the noun head outward instead of memorizing isolated determiners.",
      "Tính đếm được chi phối số và lượng từ; tham chiếu chi phối mạo từ và đại từ. Hãy xây từ danh từ trung tâm ra ngoài thay vì học rời từng determiner.",
    ),
    rows: Object.freeze([
      {
        label: "Countability",
        cue: text("unit or mass/abstract quantity", "đơn vị hay khối/lượng trừu tượng"),
        formula: "countable ↔ uncountable",
      },
      {
        label: "Articles",
        cue: text("new · identifiable · general", "mới · xác định được · nói chung"),
        formula: "a/an · the · Ø",
      },
      {
        label: "Quantity",
        cue: text("countability + speaker viewpoint", "tính đếm được + góc nhìn"),
        formula: "many/few · much/little · some/any",
      },
      {
        label: "Reference",
        cue: text("track people and things clearly", "theo dõi người/vật rõ ràng"),
        formula: "pronoun ↔ clear antecedent",
      },
    ]),
  }),
  "tenses-time": Object.freeze({
    title: text("Choose the time relationship before the tense name", "Chọn quan hệ thời gian trước khi nhớ tên thì"),
    copy: text(
      "Ask whether the event is a habit/state, in progress, completed with a current link, or viewed from another reference point.",
      "Hãy hỏi sự việc là thói quen/trạng thái, đang diễn ra, đã hoàn tất nhưng còn liên hệ hiện tại, hay được nhìn từ một mốc thời gian khác.",
    ),
    rows: Object.freeze([
      {
        label: "Present simple",
        cue: text("habit · fact · stable state", "thói quen · sự thật · trạng thái ổn định"),
        formula: "V1 / V-s(es)",
      },
      {
        label: "Present continuous",
        cue: text("in progress · temporary · arranged", "đang diễn ra · tạm thời · đã sắp xếp"),
        formula: "am/is/are + V-ing",
      },
      {
        label: "Present perfect",
        cue: text("past → now · result · experience", "quá khứ → hiện tại · kết quả · trải nghiệm"),
        formula: "have/has + V3",
      },
      {
        label: "Present perfect continuous",
        cue: text("activity/duration → now", "hoạt động/thời lượng → hiện tại"),
        formula: "have/has been + V-ing",
      },
    ]),
  }),
  "conditionals-wishes": Object.freeze({
    title: text("Think about reality, not just numbered types", "Hãy nghĩ về mức độ thực tế, không chỉ nhớ số loại"),
    copy: text(
      "The verb form tells the listener how the speaker sees the condition: general fact, realistic future, imagined present/future, or unreal past.",
      "Dạng động từ cho người nghe biết người nói nhìn điều kiện như thế nào: sự thật chung, tương lai thực tế, hiện tại/tương lai giả định hay quá khứ không có thật.",
    ),
    rows: Object.freeze([
      { label: "Zero", cue: text("general truth", "sự thật chung"), formula: "if + present → present" },
      { label: "First", cue: text("realistic future", "tương lai thực tế"), formula: "if + present → will + V1" },
      {
        label: "Second",
        cue: text("unreal / remote now or future", "hiện tại/tương lai giả định, xa thực tế"),
        formula: "if + past → would + V1",
      },
      { label: "Third", cue: text("unreal past", "quá khứ không có thật"), formula: "if + had + V3 → would have + V3" },
    ]),
  }),
  "modals-auxiliaries": Object.freeze({
    title: text("Choose the meaning first, then the modal", "Chọn ý nghĩa trước, rồi chọn modal"),
    copy: text(
      "Modal verbs encode the speaker's stance: ability, permission, obligation, advice, possibility or confidence in a deduction.",
      "Modal verb mã hóa thái độ của người nói: khả năng, xin phép, nghĩa vụ, lời khuyên, khả năng xảy ra hoặc mức độ chắc chắn của suy luận.",
    ),
    rows: Object.freeze([
      { label: "Ability", cue: text("can · could", "can · could"), formula: "modal + V1" },
      { label: "Obligation", cue: text("must · have to", "must · have to"), formula: "must + V1 / have to + V1" },
      { label: "Advice", cue: text("should · ought to", "should · ought to"), formula: "should + V1" },
      {
        label: "Deduction",
        cue: text("must · may/might · can't", "must · may/might · can't"),
        formula: "modal + V1 / be",
      },
    ]),
  }),
  "verb-patterns": Object.freeze({
    title: text("Learn the complement pattern with the verb", "Học mẫu bổ ngữ cùng với động từ"),
    copy: text(
      "The choice between to-infinitive, gerund and bare infinitive is often lexical. Treat meaning-changing pairs as different patterns, not interchangeable forms.",
      "Việc chọn to-infinitive, gerund hay bare infinitive thường phụ thuộc từng từ. Hãy học các cặp đổi nghĩa như những mẫu khác nhau, không phải dạng thay thế cho nhau.",
    ),
    rows: Object.freeze([
      {
        label: "to-infinitive",
        cue: text("want · decide · hope · plan", "want · decide · hope · plan"),
        formula: "verb + to + V1",
      },
      {
        label: "gerund",
        cue: text("enjoy · avoid · consider · finish", "enjoy · avoid · consider · finish"),
        formula: "verb + V-ing",
      },
      {
        label: "bare infinitive",
        cue: text("modals · make · let", "modal · make · let"),
        formula: "modal/make/let + V1",
      },
      {
        label: "meaning changes",
        cue: text("remember · stop · try", "remember · stop · try"),
        formula: "V-ing ≠ to + V1",
      },
    ]),
  }),
  "passive-causative": Object.freeze({
    title: text(
      "First choose the focus: doer, receiver or arranged action",
      "Trước hết chọn trọng tâm: người làm, đối tượng nhận hành động hay hành động được sắp xếp",
    ),
    copy: text(
      "Passive grammar changes information focus; causative grammar changes who is responsible for arranging or causing the action.",
      "Ngữ pháp bị động thay đổi trọng tâm thông tin; causative thay đổi ai là người sắp xếp hoặc khiến hành động xảy ra.",
    ),
    rows: Object.freeze([
      {
        label: "Passive",
        cue: text("focus on receiver/result", "tập trung vào đối tượng/kết quả"),
        formula: "be + V3",
      },
      {
        label: "Passive tense",
        cue: text("tense lives on be", "thì nằm trên be"),
        formula: "is/was/has been/will be + V3",
      },
      { label: "Have/get done", cue: text("arrange a service", "sắp xếp dịch vụ"), formula: "have/get + object + V3" },
      {
        label: "Cause a person",
        cue: text("make · let · have · get", "make · let · have · get"),
        formula: "make/let/have + person + V1 · get + person + to V1",
      },
    ]),
  }),
  "reported-speech": Object.freeze({
    title: text(
      "Reported speech is a change of viewpoint, not a word-for-word conversion",
      "Câu tường thuật là thay đổi góc nhìn, không phải đổi từng từ máy móc",
    ),
    copy: text(
      "Decide what kind of message you are reporting, then adjust word order, pronouns, time references and tense only where the new viewpoint requires it.",
      "Xác định loại thông điệp đang tường thuật, rồi chỉ điều chỉnh trật tự từ, đại từ, mốc thời gian và thì khi góc nhìn mới yêu cầu.",
    ),
    rows: Object.freeze([
      {
        label: "Statement",
        cue: text("say / tell", "say / tell"),
        formula: "say (that) + clause · tell + person + clause",
      },
      {
        label: "Question",
        cue: text("statement word order", "trật tự câu khẳng định"),
        formula: "ask + wh-/if/whether + S + V",
      },
      { label: "Command", cue: text("tell / ask someone", "tell / ask ai đó"), formula: "tell/ask + person + to + V1" },
      {
        label: "Viewpoint",
        cue: text("backshift only when needed", "chỉ backshift khi cần"),
        formula: "present → past · will → would · can → could",
      },
    ]),
  }),
  "adjectives-adverbs": Object.freeze({
    title: text(
      "Decide what you are modifying before choosing form or position",
      "Xác định thành phần được bổ nghĩa trước khi chọn dạng hoặc vị trí",
    ),
    copy: text(
      "Adjectives describe noun-related properties and states; adverbs modify actions, degrees or whole propositions. Comparison adds a scale on top of that basic function.",
      "Tính từ mô tả thuộc tính/trạng thái gắn với danh từ; trạng từ bổ nghĩa cho hành động, mức độ hoặc toàn phát biểu. So sánh thêm một thang đo lên chức năng cơ bản đó.",
    ),
    rows: Object.freeze([
      {
        label: "Adjective",
        cue: text("noun property or state", "thuộc tính/trạng thái của danh từ"),
        formula: "adjective + noun · linking V + adjective",
      },
      {
        label: "Adverb",
        cue: text("action · degree · clause stance", "hành động · mức độ · thái độ mệnh đề"),
        formula: "V + adverb · adverb + adjective",
      },
      {
        label: "Comparison",
        cue: text("difference or equality", "khác biệt hoặc ngang bằng"),
        formula: "-er/more · -est/most · as...as",
      },
      {
        label: "Placement",
        cue: text("position follows scope", "vị trí theo phạm vi bổ nghĩa"),
        formula: "frequency ≠ manner ≠ viewpoint",
      },
    ]),
  }),
  "prepositions-linking": Object.freeze({
    title: text(
      "Name the relationship first; choose the connector second",
      "Xác định quan hệ trước; chọn giới từ/từ nối sau",
    ),
    copy: text(
      "Prepositions map relations in time, space and lexical patterns; conjunctions and linking adverbials map logical relations between ideas. Direct translation is less reliable than identifying the relationship.",
      "Giới từ biểu diễn quan hệ thời gian, không gian và mẫu từ vựng; liên từ và linking adverbial biểu diễn quan hệ logic giữa các ý. Dịch từng từ kém tin cậy hơn việc xác định quan hệ.",
    ),
    rows: Object.freeze([
      {
        label: "Time/space",
        cue: text("point · area · path · duration", "mốc · khu vực · đường đi · thời lượng"),
        formula: "at/in/on · to/into/across · for/since",
      },
      {
        label: "Lexical pattern",
        cue: text("learn the whole chunk", "học cả cụm"),
        formula: "depend on · interested in · reason for",
      },
      {
        label: "Clause link",
        cue: text("reason · contrast · condition", "lý do · tương phản · điều kiện"),
        formula: "because · although · if",
      },
      {
        label: "Discourse link",
        cue: text("connect complete propositions", "nối các phát biểu hoàn chỉnh"),
        formula: "however · therefore · moreover",
      },
    ]),
  }),
  clauses: Object.freeze({
    title: text(
      "See what role the clause plays inside the larger sentence",
      "Nhìn vai trò của mệnh đề trong câu lớn hơn",
    ),
    copy: text(
      "A clause can stand independently, fill a noun position, modify a noun, or act adverbially. Reduction is useful only when the omitted subject and relationship remain clear.",
      "Một mệnh đề có thể đứng độc lập, chiếm vị trí danh từ, bổ nghĩa danh từ hoặc làm trạng ngữ. Rút gọn chỉ hữu ích khi chủ ngữ bị lược và quan hệ vẫn rõ.",
    ),
    rows: Object.freeze([
      {
        label: "Main/dependent",
        cue: text("complete vs attached proposition", "phát biểu hoàn chỉnh và phụ thuộc"),
        formula: "main clause + dependent clause",
      },
      {
        label: "Noun clause",
        cue: text("fills subject/object/complement role", "chiếm vai trò chủ ngữ/tân ngữ/bổ ngữ"),
        formula: "that/wh-/whether + S + V",
      },
      { label: "Relative", cue: text("modifies a noun", "bổ nghĩa cho danh từ"), formula: "noun + who/which/that..." },
      {
        label: "Reduced",
        cue: text("compress when reference is clear", "rút gọn khi tham chiếu rõ"),
        formula: "V-ing · V3 · having + V3",
      },
    ]),
  }),
  "agreement-information": Object.freeze({
    title: text(
      "Keep grammar aligned, then shape the information flow",
      "Giữ hòa hợp ngữ pháp, rồi tổ chức dòng thông tin",
    ),
    copy: text(
      "The grammatical head controls agreement and pronouns need clear antecedents. Once reference is stable, English often moves heavier or newer information toward the end for easier processing.",
      "Danh từ trung tâm chi phối hòa hợp và đại từ cần tiền ngữ rõ. Khi tham chiếu đã ổn, tiếng Anh thường đưa thông tin nặng hoặc mới về cuối để dễ xử lý.",
    ),
    rows: Object.freeze([
      {
        label: "Agreement",
        cue: text("find the subject head", "tìm hạt nhân chủ ngữ"),
        formula: "head noun ↔ finite verb",
      },
      {
        label: "Existence",
        cue: text("introduce new entities", "giới thiệu thực thể mới"),
        formula: "there + be + noun phrase",
      },
      { label: "Reference", cue: text("one clear antecedent", "một tiền ngữ rõ"), formula: "noun phrase → pronoun" },
      {
        label: "Information flow",
        cue: text("given/light → new/heavy", "đã biết/nhẹ → mới/nặng"),
        formula: "topic → focus",
      },
    ]),
  }),
  "advanced-structures": Object.freeze({
    title: text(
      "Use marked grammar only when it changes focus, stance or information flow",
      "Chỉ dùng cấu trúc đánh dấu khi nó thay đổi trọng tâm, stance hoặc dòng thông tin",
    ),
    copy: text(
      "Advanced grammar is not a collection of decorative alternatives. Inversion, clefts, fronting, ellipsis, nominalisation and hedging each solve a discourse problem: emphasis, compression, reference, register or claim strength.",
      "Ngữ pháp nâng cao không phải tập hợp biến thể trang trí. Đảo ngữ, cleft, fronting, ellipsis, nominalisation và hedging đều giải quyết vấn đề diễn ngôn: nhấn mạnh, cô đọng, tham chiếu, register hoặc độ mạnh khẳng định.",
    ),
    rows: Object.freeze([
      {
        label: "Focus",
        cue: text("contrast or foreground one element", "đối lập hoặc đưa một thành phần lên trọng tâm"),
        formula: "cleft · fronting · inversion",
      },
      {
        label: "Compression",
        cue: text("avoid recoverable repetition", "tránh lặp phần có thể khôi phục"),
        formula: "ellipsis · substitution",
      },
      {
        label: "Register",
        cue: text("formal density or mandated form", "mật độ trang trọng hoặc dạng yêu cầu"),
        formula: "subjunctive · nominalisation",
      },
      {
        label: "Stance",
        cue: text("calibrate certainty and responsibility", "điều chỉnh độ chắc chắn và trách nhiệm"),
        formula: "may/might · appear · suggest",
      },
    ]),
  }),
});

export function grammarLesson(topicId: unknown): GrammarLesson | null {
  return GRAMMAR_LESSONS[String(topicId || "")] || null;
}

export function grammarGroupGuide(groupId: unknown): GrammarGroupGuide | null {
  return GRAMMAR_GROUP_GUIDES[String(groupId || "")] || null;
}

export function localizeGrammarValue(value: unknown, locale: GrammarLocale = "en"): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "object") {
    const { en, vi } = value as { en?: unknown; vi?: unknown };
    if (typeof en === "string" || typeof vi === "string") {
      const first = locale === "vi" ? vi : en;
      const second = locale === "vi" ? en : vi;
      return String(first || second || "");
    }
  }
  return String(value);
}

export function grammarLessonSearchText(topicId: unknown): string {
  const item = grammarLesson(topicId);
  if (!item) return "";
  const values: string[] = [];
  collectStrings(item, values);
  return values.join(" ");
}

function collectStrings(value: unknown, output: string[]): void {
  if (value == null) return;
  if (typeof value === "string") {
    output.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, output);
    return;
  }
  if (typeof value === "object") {
    for (const item of Object.values(value)) collectStrings(item, output);
  }
}
