import type { LocalizedText } from "../grammar/types";

export type IpaSoundType = "vowel" | "diphthong" | "consonant";
export type IpaFilter = "all" | "vowels" | "diphthongs" | "consonants";

export interface IpaExample {
  readonly word: string;
  readonly ipa: string;
}

export interface IpaContrast {
  readonly symbol: string;
  readonly word: string;
  readonly ipa: string;
  readonly note: LocalizedText;
}

export interface IpaSound {
  readonly id: string;
  readonly symbol: string;
  readonly type: IpaSoundType;
  readonly groupId: string;
  readonly cue: LocalizedText;
  readonly examples: readonly IpaExample[];
  readonly voiced: boolean | null;
  readonly contrast: IpaContrast | null;
  readonly aliases: readonly string[];
}

export interface IpaGroup {
  readonly id: string;
  readonly type: IpaSoundType;
  readonly title: LocalizedText;
  readonly copy: LocalizedText;
}

export interface IpaListenChallenge {
  readonly word: string;
  readonly ipa: string;
  readonly answerId: string;
  readonly contrastId: string;
  readonly choices: readonly string[];
}

export interface IpaReadChallenge {
  readonly prompt: string;
  readonly answer: string;
  readonly choices: readonly string[];
}

interface SoundOptions {
  readonly voiced?: boolean | null;
  readonly contrast?: IpaContrast | null;
  readonly aliases?: readonly string[];
}

const text = (en: string, vi: string): LocalizedText => Object.freeze({ en, vi });
const example = (word: string, ipa: string): IpaExample => Object.freeze({ word, ipa });
const contrast = (symbol: string, word: string, ipa: string, note: LocalizedText): IpaContrast =>
  Object.freeze({ symbol, word, ipa, note });
const sound = (
  id: string,
  symbol: string,
  type: IpaSoundType,
  groupId: string,
  cue: LocalizedText,
  examples: IpaExample[],
  options: SoundOptions = {},
): IpaSound =>
  Object.freeze({
    id,
    symbol,
    type,
    groupId,
    cue,
    examples: Object.freeze(examples),
    voiced: options.voiced ?? null,
    contrast: options.contrast || null,
    aliases: Object.freeze(options.aliases || []),
  });

export const IPA_GROUPS: readonly IpaGroup[] = Object.freeze([
  {
    id: "short-vowels",
    type: "vowel",
    title: text("Short & neutral vowels", "Nguyên âm ngắn & trung tính"),
    copy: text(
      "Keep the vowel compact. Schwa /ə/ is the relaxed centre of many unstressed syllables.",
      "Giữ âm gọn. Schwa /ə/ là âm trung tính, thư giãn trong nhiều âm tiết không nhấn.",
    ),
  },
  {
    id: "long-vowels",
    type: "vowel",
    title: text("Long vowels", "Nguyên âm dài"),
    copy: text(
      "Hold a stable vowel quality a little longer; length marks are written with ː.",
      "Giữ chất âm ổn định lâu hơn một chút; dấu ː biểu thị độ dài trong cách ghi IPA này.",
    ),
  },
  {
    id: "diphthongs",
    type: "diphthong",
    title: text("Diphthongs", "Nguyên âm đôi"),
    copy: text(
      "Start in one vowel position and glide smoothly toward another without breaking the syllable.",
      "Bắt đầu ở một vị trí nguyên âm rồi lướt mượt sang vị trí khác trong cùng một âm tiết.",
    ),
  },
  {
    id: "plosives",
    type: "consonant",
    title: text("Plosives", "Phụ âm tắc"),
    copy: text(
      "Stop the airflow briefly, then release it. Pairs differ mainly by voice.",
      "Chặn luồng hơi trong chốc lát rồi bật ra. Các cặp chủ yếu khác nhau ở độ rung của dây thanh.",
    ),
  },
  {
    id: "fricatives",
    type: "consonant",
    title: text("Fricatives", "Phụ âm xát"),
    copy: text(
      "Narrow the airflow enough to create friction. Feel where the air is rubbing.",
      "Thu hẹp đường hơi để tạo ma sát. Chú ý vị trí luồng hơi cọ xát.",
    ),
  },
  {
    id: "affricates",
    type: "consonant",
    title: text("Affricates", "Phụ âm tắc-xát"),
    copy: text(
      "Begin with a stop and release straight into friction as one sound.",
      "Bắt đầu bằng động tác chặn hơi rồi nhả trực tiếp thành âm xát, như một âm duy nhất.",
    ),
  },
  {
    id: "nasals",
    type: "consonant",
    title: text("Nasals", "Phụ âm mũi"),
    copy: text(
      "Block the mouth route and let the voiced airflow escape through the nose.",
      "Chặn đường hơi qua miệng và để luồng hơi hữu thanh thoát qua mũi.",
    ),
  },
  {
    id: "approximants",
    type: "consonant",
    title: text("Approximants", "Phụ âm tiếp cận"),
    copy: text(
      "Bring articulators close without enough friction to make a hiss.",
      "Đưa các bộ phận phát âm lại gần nhau nhưng không đủ hẹp để tạo tiếng xát.",
    ),
  },
]);

export const IPA_SOUNDS: readonly IpaSound[] = Object.freeze([
  sound(
    "i-short",
    "/ɪ/",
    "vowel",
    "short-vowels",
    text(
      "Relax the lips. Keep the tongue high and slightly forward; make it shorter and looser than /iː/.",
      "Thả lỏng môi. Nâng lưỡi cao và hơi về trước; âm ngắn và lỏng hơn /iː/.",
    ),
    [example("ship", "/ʃɪp/"), example("sit", "/sɪt/")],
    {
      contrast: contrast(
        "/iː/",
        "sheep",
        "/ʃiːp/",
        text("Do not turn /ɪ/ into the longer, tenser /iː/.", "Đừng kéo /ɪ/ thành /iː/ dài và căng hơn."),
      ),
      aliases: ["ship", "sit"],
    },
  ),
  sound(
    "e",
    "/e/",
    "vowel",
    "short-vowels",
    text(
      "Keep the tongue mid-front and the jaw slightly open. The sound is clear and short.",
      "Giữ lưỡi ở vị trí giữa-phía trước, hàm mở nhẹ. Âm rõ và ngắn.",
    ),
    [example("bed", "/bed/"), example("ten", "/ten/")],
    {
      contrast: contrast("/æ/", "bad", "/bæd/", text("Open the jaw more for /æ/.", "Mở hàm nhiều hơn khi phát /æ/.")),
      aliases: ["bed", "ten"],
    },
  ),
  sound(
    "ae",
    "/æ/",
    "vowel",
    "short-vowels",
    text(
      "Open the jaw wider, spread the lips slightly and keep the tongue low-front.",
      "Mở hàm rộng hơn, môi hơi kéo ngang và giữ lưỡi thấp-phía trước.",
    ),
    [example("cat", "/kæt/"), example("bad", "/bæd/")],
    {
      contrast: contrast("/e/", "bed", "/bed/", text("/æ/ is more open than /e/.", "/æ/ mở hơn /e/.")),
      aliases: ["cat", "bad"],
    },
  ),
  sound(
    "uh",
    "/ʌ/",
    "vowel",
    "short-vowels",
    text(
      "Keep the tongue central and the jaw relaxed. Make a short, open sound without rounding the lips.",
      "Giữ lưỡi ở giữa và hàm thư giãn. Phát âm ngắn, mở, không tròn môi.",
    ),
    [example("cup", "/kʌp/"), example("cut", "/kʌt/")],
    {
      contrast: contrast(
        "/æ/",
        "cat",
        "/kæt/",
        text("Keep /ʌ/ central; /æ/ is lower and further forward.", "Giữ /ʌ/ ở giữa; /æ/ thấp hơn và về trước hơn."),
      ),
      aliases: ["cup", "cut"],
    },
  ),
  sound(
    "o-short",
    "/ɒ/",
    "vowel",
    "short-vowels",
    text(
      "Round the lips lightly and keep the tongue low-back. This learner symbol is especially common in UK dictionaries.",
      "Tròn môi nhẹ và giữ lưỡi thấp-phía sau. Ký hiệu này đặc biệt phổ biến trong từ điển theo Anh-Anh.",
    ),
    [example("hot", "/hɒt/"), example("lot", "/lɒt/")],
    {
      contrast: contrast(
        "/ɔː/",
        "caught",
        "/kɔːt/",
        text(
          "/ɒ/ is shorter and more open; many US accents merge this contrast differently.",
          "/ɒ/ ngắn và mở hơn; nhiều giọng Mỹ xử lý cặp âm này khác.",
        ),
      ),
      aliases: ["hot", "lot"],
    },
  ),
  sound(
    "u-short",
    "/ʊ/",
    "vowel",
    "short-vowels",
    text(
      "Round the lips gently. Keep the tongue high-back but relaxed; do not hold it as long as /uː/.",
      "Tròn môi nhẹ. Giữ lưỡi cao-phía sau nhưng thư giãn; không kéo dài như /uː/.",
    ),
    [example("book", "/bʊk/"), example("full", "/fʊl/")],
    {
      contrast: contrast(
        "/uː/",
        "fool",
        "/fuːl/",
        text("/ʊ/ is shorter and less tense than /uː/.", "/ʊ/ ngắn và ít căng hơn /uː/."),
      ),
      aliases: ["book", "full"],
    },
  ),
  sound(
    "schwa",
    "/ə/",
    "vowel",
    "short-vowels",
    text(
      "Relax everything: neutral tongue, neutral lips, weak stress. Schwa normally appears in unstressed syllables.",
      "Thả lỏng toàn bộ: lưỡi và môi ở vị trí trung tính, trọng âm yếu. Schwa thường nằm trong âm tiết không nhấn.",
    ),
    [example("about", "/əˈbaʊt/"), example("teacher", "/ˈtiːtʃə/")],
    { aliases: ["schwa", "about", "unstressed"] },
  ),

  sound(
    "i-long",
    "/iː/",
    "vowel",
    "long-vowels",
    text(
      "Spread the lips slightly and keep the tongue high-front. Hold the sound steady and tense.",
      "Môi hơi kéo ngang, lưỡi cao-phía trước. Giữ âm ổn định và căng hơn.",
    ),
    [example("sheep", "/ʃiːp/"), example("see", "/siː/")],
    {
      contrast: contrast(
        "/ɪ/",
        "ship",
        "/ʃɪp/",
        text("Keep /iː/ longer and tenser than /ɪ/.", "Giữ /iː/ dài và căng hơn /ɪ/."),
      ),
      aliases: ["sheep", "see"],
    },
  ),
  sound(
    "a-long",
    "/ɑː/",
    "vowel",
    "long-vowels",
    text(
      "Open the jaw and keep the tongue low-back. Hold a broad, unrounded vowel.",
      "Mở hàm và giữ lưỡi thấp-phía sau. Kéo một âm rộng, không tròn môi.",
    ),
    [example("car", "/kɑː/"), example("start", "/stɑːt/")],
    {
      contrast: contrast(
        "/æ/",
        "cat",
        "/kæt/",
        text("/ɑː/ is longer and further back than /æ/.", "/ɑː/ dài hơn và lùi về sau hơn /æ/."),
      ),
      aliases: ["car", "start"],
    },
  ),
  sound(
    "aw-long",
    "/ɔː/",
    "vowel",
    "long-vowels",
    text(
      "Round the lips and keep the tongue mid-low at the back. Hold the sound steadily.",
      "Tròn môi và giữ lưỡi ở vị trí giữa-thấp phía sau. Kéo âm ổn định.",
    ),
    [example("law", "/lɔː/"), example("caught", "/kɔːt/")],
    {
      contrast: contrast(
        "/ɒ/",
        "cot",
        "/kɒt/",
        text("/ɔː/ is longer and usually less open than /ɒ/.", "/ɔː/ dài hơn và thường khép hơn /ɒ/."),
      ),
      aliases: ["law", "caught"],
    },
  ),
  sound(
    "u-long",
    "/uː/",
    "vowel",
    "long-vowels",
    text(
      "Round the lips more firmly and keep the tongue high-back. Hold the vowel without adding a glide.",
      "Tròn môi rõ hơn và giữ lưỡi cao-phía sau. Kéo nguyên âm ổn định, không thêm âm lướt.",
    ),
    [example("blue", "/bluː/"), example("fool", "/fuːl/")],
    {
      contrast: contrast(
        "/ʊ/",
        "full",
        "/fʊl/",
        text("/uː/ is longer and more tense than /ʊ/.", "/uː/ dài và căng hơn /ʊ/."),
      ),
      aliases: ["blue", "fool"],
    },
  ),
  sound(
    "er-long",
    "/ɜː/",
    "vowel",
    "long-vowels",
    text(
      "Keep the lips neutral and the tongue central. In non-rhotic UK pronunciation, hold the central vowel without a final /r/.",
      "Giữ môi trung tính và lưỡi ở giữa. Trong cách phát âm Anh không-rhotic, kéo nguyên âm giữa mà không bật /r/ cuối.",
    ),
    [example("bird", "/bɜːd/"), example("work", "/wɜːk/")],
    {
      contrast: contrast(
        "/ɔː/",
        "board",
        "/bɔːd/",
        text("Keep /ɜː/ central and unrounded.", "Giữ /ɜː/ ở giữa và không tròn môi."),
      ),
      aliases: ["bird", "work"],
    },
  ),

  sound(
    "ay",
    "/eɪ/",
    "diphthong",
    "diphthongs",
    text(
      "Start around /e/ and glide upward toward /ɪ/. Keep the glide inside one syllable.",
      "Bắt đầu gần /e/ rồi lướt lên về phía /ɪ/. Giữ toàn bộ chuyển động trong một âm tiết.",
    ),
    [example("day", "/deɪ/"), example("late", "/leɪt/")],
    {
      contrast: contrast(
        "/e/",
        "pen",
        "/pen/",
        text("/eɪ/ moves; /e/ stays in one position.", "/eɪ/ có chuyển động; /e/ giữ một vị trí."),
      ),
      aliases: ["day", "late"],
    },
  ),
  sound(
    "eye",
    "/aɪ/",
    "diphthong",
    "diphthongs",
    text(
      "Start open and central, then glide high-front toward /ɪ/.",
      "Bắt đầu mở ở giữa rồi lướt lên cao-phía trước về /ɪ/.",
    ),
    [example("my", "/maɪ/"), example("time", "/taɪm/")],
    {
      contrast: contrast(
        "/eɪ/",
        "tame",
        "/teɪm/",
        text(
          "Both glide upward, but /aɪ/ starts much more open.",
          "Cả hai đều lướt lên, nhưng /aɪ/ bắt đầu mở hơn nhiều.",
        ),
      ),
      aliases: ["my", "time"],
    },
  ),
  sound(
    "oy",
    "/ɔɪ/",
    "diphthong",
    "diphthongs",
    text(
      "Start with rounded lips around /ɔ/ and glide forward toward /ɪ/.",
      "Bắt đầu với môi tròn gần /ɔ/ rồi lướt về trước tới /ɪ/.",
    ),
    [example("boy", "/bɔɪ/"), example("choice", "/tʃɔɪs/")],
    {
      contrast: contrast(
        "/aɪ/",
        "buy",
        "/baɪ/",
        text("Listen to the rounded starting point in /ɔɪ/.", "Nghe điểm bắt đầu tròn môi của /ɔɪ/."),
      ),
      aliases: ["boy", "choice"],
    },
  ),
  sound(
    "ow",
    "/aʊ/",
    "diphthong",
    "diphthongs",
    text(
      "Start open, then glide to a high-back rounded position near /ʊ/.",
      "Bắt đầu mở rồi lướt tới vị trí cao-phía sau và tròn môi gần /ʊ/.",
    ),
    [example("now", "/naʊ/"), example("town", "/taʊn/")],
    {
      contrast: contrast(
        "/əʊ/",
        "tone",
        "/təʊn/",
        text("/aʊ/ begins more open than /əʊ/.", "/aʊ/ bắt đầu mở hơn /əʊ/."),
      ),
      aliases: ["now", "town"],
    },
  ),
  sound(
    "oh",
    "/əʊ/",
    "diphthong",
    "diphthongs",
    text(
      "Start central and glide toward a rounded /ʊ/-like position. Many US dictionaries write a similar GOAT vowel as /oʊ/.",
      "Bắt đầu ở giữa rồi lướt tới vị trí tròn môi gần /ʊ/. Nhiều từ điển Mỹ ghi nguyên âm GOAT tương tự là /oʊ/.",
    ),
    [example("go", "/ɡəʊ/"), example("road", "/rəʊd/")],
    {
      contrast: contrast(
        "/aʊ/",
        "loud",
        "/laʊd/",
        text("/əʊ/ starts central; /aʊ/ starts open.", "/əʊ/ bắt đầu ở giữa; /aʊ/ bắt đầu mở."),
      ),
      aliases: ["go", "road", "oʊ"],
    },
  ),
  sound(
    "ear",
    "/ɪə/",
    "diphthong",
    "diphthongs",
    text(
      "Start near /ɪ/ and glide toward central schwa. This distinction is strongest in traditional non-rhotic UK transcription.",
      "Bắt đầu gần /ɪ/ rồi lướt về schwa ở giữa. Sự phân biệt này rõ nhất trong cách phiên âm Anh-Anh không-rhotic truyền thống.",
    ),
    [example("near", "/nɪə/"), example("beer", "/bɪə/")],
    {
      contrast: contrast("/eə/", "bear", "/beə/", text("/ɪə/ starts higher than /eə/.", "/ɪə/ bắt đầu cao hơn /eə/.")),
      aliases: ["near", "beer"],
    },
  ),
  sound(
    "air",
    "/eə/",
    "diphthong",
    "diphthongs",
    text(
      "Start around /e/ and relax toward schwa. Keep the first part more open than /ɪə/.",
      "Bắt đầu gần /e/ rồi thả về schwa. Phần đầu mở hơn /ɪə/.",
    ),
    [example("hair", "/heə/"), example("fair", "/feə/")],
    {
      contrast: contrast(
        "/ɪə/",
        "fear",
        "/fɪə/",
        text("Compare the opening vowel: /e/ versus /ɪ/.", "So sánh nguyên âm mở đầu: /e/ với /ɪ/."),
      ),
      aliases: ["hair", "fair"],
    },
  ),
  sound(
    "ure",
    "/ʊə/",
    "diphthong",
    "diphthongs",
    text(
      "Start near /ʊ/ and glide toward schwa. In many modern accents this sequence merges with other vowels, so dictionary notation varies.",
      "Bắt đầu gần /ʊ/ rồi lướt về schwa. Trong nhiều giọng hiện đại, chuỗi này nhập với nguyên âm khác nên ký hiệu từ điển có thể khác.",
    ),
    [example("tour", "/tʊə/"), example("pure", "/pjʊə/")],
    {
      contrast: contrast(
        "/ɔː/",
        "tore",
        "/tɔː/",
        text(
          "Traditional UK transcription contrasts a glide /ʊə/ with steady /ɔː/.",
          "Phiên âm Anh-Anh truyền thống phân biệt âm lướt /ʊə/ với /ɔː/ ổn định.",
        ),
      ),
      aliases: ["tour", "pure"],
    },
  ),

  sound(
    "p",
    "/p/",
    "consonant",
    "plosives",
    text(
      "Close both lips, build pressure, then release without vocal-fold vibration.",
      "Khép hai môi, tích áp lực rồi bật ra mà không rung dây thanh.",
    ),
    [example("pat", "/pæt/"), example("cap", "/kæp/")],
    {
      voiced: false,
      contrast: contrast(
        "/b/",
        "bat",
        "/bæt/",
        text("Same lip movement; /b/ adds voice.", "Cùng động tác môi; /b/ có thêm rung dây thanh."),
      ),
    },
  ),
  sound(
    "b",
    "/b/",
    "consonant",
    "plosives",
    text(
      "Close both lips, build pressure and release while the vocal folds vibrate.",
      "Khép hai môi, tích áp lực rồi bật ra trong khi dây thanh rung.",
    ),
    [example("bat", "/bæt/"), example("cab", "/kæb/")],
    {
      voiced: true,
      contrast: contrast(
        "/p/",
        "pat",
        "/pæt/",
        text("Same lip movement; /p/ is voiceless.", "Cùng động tác môi; /p/ không rung dây thanh."),
      ),
    },
  ),
  sound(
    "t",
    "/t/",
    "consonant",
    "plosives",
    text(
      "Touch the tongue tip just behind the upper teeth, stop the air, then release without voice.",
      "Chạm đầu lưỡi ngay sau răng trên, chặn hơi rồi bật ra không rung dây thanh.",
    ),
    [example("ten", "/ten/"), example("cat", "/kæt/")],
    {
      voiced: false,
      contrast: contrast(
        "/d/",
        "den",
        "/den/",
        text(
          "Keep the tongue position; switch voice off for /t/.",
          "Giữ nguyên vị trí lưỡi; tắt rung dây thanh cho /t/.",
        ),
      ),
    },
  ),
  sound(
    "d",
    "/d/",
    "consonant",
    "plosives",
    text(
      "Use the same tongue contact as /t/, but keep the vocal folds vibrating through the release.",
      "Dùng cùng điểm chạm lưỡi như /t/ nhưng giữ dây thanh rung khi bật âm.",
    ),
    [example("den", "/den/"), example("bad", "/bæd/")],
    {
      voiced: true,
      contrast: contrast(
        "/t/",
        "ten",
        "/ten/",
        text("/d/ is the voiced partner of /t/.", "/d/ là cặp hữu thanh của /t/."),
      ),
    },
  ),
  sound(
    "k",
    "/k/",
    "consonant",
    "plosives",
    text(
      "Raise the back of the tongue to the soft palate, stop the air and release without voice.",
      "Nâng phần sau lưỡi chạm ngạc mềm, chặn hơi rồi bật ra không rung dây thanh.",
    ),
    [example("coat", "/kəʊt/"), example("back", "/bæk/")],
    {
      voiced: false,
      contrast: contrast(
        "/ɡ/",
        "goat",
        "/ɡəʊt/",
        text("Same tongue position; /ɡ/ adds voice.", "Cùng vị trí lưỡi; /ɡ/ có rung dây thanh."),
      ),
    },
  ),
  sound(
    "g",
    "/ɡ/",
    "consonant",
    "plosives",
    text(
      "Raise the back of the tongue to the soft palate and release the stop with vocal-fold vibration.",
      "Nâng phần sau lưỡi chạm ngạc mềm rồi bật âm trong khi dây thanh rung.",
    ),
    [example("goat", "/ɡəʊt/"), example("bag", "/bæɡ/")],
    {
      voiced: true,
      contrast: contrast(
        "/k/",
        "coat",
        "/kəʊt/",
        text("/ɡ/ is the voiced partner of /k/.", "/ɡ/ là cặp hữu thanh của /k/."),
      ),
    },
  ),

  sound(
    "f",
    "/f/",
    "consonant",
    "fricatives",
    text(
      "Touch the lower lip lightly to the upper teeth and push air through without voice.",
      "Chạm nhẹ môi dưới vào răng trên rồi đẩy hơi qua, không rung dây thanh.",
    ),
    [example("fan", "/fæn/"), example("safe", "/seɪf/")],
    {
      voiced: false,
      contrast: contrast(
        "/v/",
        "van",
        "/væn/",
        text(
          "Keep the same lip-teeth contact; add voice for /v/.",
          "Giữ cùng điểm chạm môi-răng; thêm rung dây thanh cho /v/.",
        ),
      ),
    },
  ),
  sound(
    "v",
    "/v/",
    "consonant",
    "fricatives",
    text(
      "Use the same lip-teeth friction as /f/, but vibrate the vocal folds.",
      "Tạo ma sát môi-răng như /f/ nhưng rung dây thanh.",
    ),
    [example("van", "/væn/"), example("save", "/seɪv/")],
    {
      voiced: true,
      contrast: contrast(
        "/f/",
        "fan",
        "/fæn/",
        text("/v/ is voiced; touch your throat to feel it.", "/v/ hữu thanh; chạm tay vào cổ để cảm nhận độ rung."),
      ),
    },
  ),
  sound(
    "theta",
    "/θ/",
    "consonant",
    "fricatives",
    text(
      "Place the tongue tip lightly between or against the teeth and blow air through without voice.",
      "Đặt nhẹ đầu lưỡi giữa hoặc sát hai hàm răng rồi thổi hơi qua, không rung dây thanh.",
    ),
    [example("thin", "/θɪn/"), example("think", "/θɪŋk/")],
    {
      voiced: false,
      contrast: contrast(
        "/s/",
        "sin",
        "/sɪn/",
        text(
          "For /θ/, the tongue is at the teeth; for /s/, it stays behind them.",
          "Với /θ/, lưỡi ở sát răng; với /s/, lưỡi nằm phía sau răng.",
        ),
      ),
      aliases: ["th", "thin"],
    },
  ),
  sound(
    "eth",
    "/ð/",
    "consonant",
    "fricatives",
    text(
      "Use the same tongue-at-the-teeth position as /θ/, but add vocal-fold vibration.",
      "Dùng vị trí lưỡi sát răng như /θ/ nhưng thêm rung dây thanh.",
    ),
    [example("this", "/ðɪs/"), example("then", "/ðen/")],
    {
      voiced: true,
      contrast: contrast(
        "/θ/",
        "thin",
        "/θɪn/",
        text(
          "The mouth position is almost the same; /ð/ is voiced.",
          "Vị trí miệng gần như giống nhau; /ð/ hữu thanh.",
        ),
      ),
      aliases: ["th", "this"],
    },
  ),
  sound(
    "s",
    "/s/",
    "consonant",
    "fricatives",
    text(
      "Keep the tongue close behind the upper teeth and send a narrow stream of air through without voice.",
      "Giữ lưỡi sát phía sau răng trên và đẩy luồng hơi hẹp qua, không rung dây thanh.",
    ),
    [example("sip", "/sɪp/"), example("rice", "/raɪs/")],
    {
      voiced: false,
      contrast: contrast(
        "/z/",
        "zip",
        "/zɪp/",
        text("Same groove and airflow; /z/ adds voice.", "Cùng rãnh lưỡi và luồng hơi; /z/ có rung dây thanh."),
      ),
    },
  ),
  sound(
    "z",
    "/z/",
    "consonant",
    "fricatives",
    text(
      "Use the /s/ tongue shape and narrow airflow while keeping the vocal folds vibrating.",
      "Dùng hình lưỡi và luồng hơi như /s/ nhưng giữ dây thanh rung.",
    ),
    [example("zip", "/zɪp/"), example("rise", "/raɪz/")],
    {
      voiced: true,
      contrast: contrast(
        "/s/",
        "sip",
        "/sɪp/",
        text("/z/ is the voiced partner of /s/.", "/z/ là cặp hữu thanh của /s/."),
      ),
    },
  ),
  sound(
    "sh",
    "/ʃ/",
    "consonant",
    "fricatives",
    text(
      "Round the lips slightly and raise the front of the tongue toward the roof of the mouth, leaving a narrow channel.",
      "Tròn môi nhẹ và nâng phần trước lưỡi về phía vòm miệng, chừa một khe hẹp cho hơi đi qua.",
    ),
    [example("ship", "/ʃɪp/"), example("wash", "/wɒʃ/")],
    {
      voiced: false,
      contrast: contrast(
        "/tʃ/",
        "chip",
        "/tʃɪp/",
        text(
          "/ʃ/ is continuous friction; /tʃ/ starts with a complete stop.",
          "/ʃ/ là ma sát liên tục; /tʃ/ bắt đầu bằng động tác chặn hơi hoàn toàn.",
        ),
      ),
      aliases: ["sh"],
    },
  ),
  sound(
    "zh",
    "/ʒ/",
    "consonant",
    "fricatives",
    text(
      "Use the /ʃ/ tongue shape but vibrate the vocal folds. It is uncommon at the beginning of English words.",
      "Dùng hình lưỡi như /ʃ/ nhưng rung dây thanh. Âm này hiếm khi đứng đầu từ tiếng Anh.",
    ),
    [example("vision", "/ˈvɪʒən/"), example("measure", "/ˈmeʒə/")],
    {
      voiced: true,
      contrast: contrast(
        "/ʃ/",
        "pressure",
        "/ˈpreʃə/",
        text(
          "The main contrast is voice: /ʒ/ vibrates, /ʃ/ does not.",
          "Khác biệt chính là độ rung: /ʒ/ rung dây thanh, /ʃ/ thì không.",
        ),
      ),
      aliases: ["vision", "measure"],
    },
  ),
  sound(
    "h",
    "/h/",
    "consonant",
    "fricatives",
    text(
      "Keep the mouth ready for the following vowel and breathe air out through an open glottis.",
      "Chuẩn bị khẩu hình cho nguyên âm sau và thở hơi ra qua thanh môn mở.",
    ),
    [example("hat", "/hæt/"), example("home", "/həʊm/")],
    {
      voiced: false,
      contrast: contrast(
        "∅",
        "at",
        "/æt/",
        text(
          "Do not drop /h/ at the start of words such as hat and heat.",
          "Đừng bỏ /h/ ở đầu các từ như hat và heat.",
        ),
      ),
      aliases: ["hat", "home"],
    },
  ),

  sound(
    "ch",
    "/tʃ/",
    "consonant",
    "affricates",
    text(
      "Stop the airflow with the tongue near the postalveolar area, then release directly into /ʃ/-like friction.",
      "Chặn hơi bằng lưỡi gần vùng sau lợi rồi nhả trực tiếp thành ma sát giống /ʃ/.",
    ),
    [example("cheap", "/tʃiːp/"), example("chair", "/tʃeə/")],
    {
      voiced: false,
      contrast: contrast(
        "/dʒ/",
        "jeep",
        "/dʒiːp/",
        text("Keep the same movement; /dʒ/ adds voice.", "Giữ cùng chuyển động; /dʒ/ có thêm rung dây thanh."),
      ),
      aliases: ["ch", "cheap"],
    },
  ),
  sound(
    "j",
    "/dʒ/",
    "consonant",
    "affricates",
    text(
      "Make the /tʃ/ stop-to-friction movement while keeping the vocal folds vibrating.",
      "Thực hiện chuyển động tắc-sang-xát như /tʃ/ nhưng giữ dây thanh rung.",
    ),
    [example("jeep", "/dʒiːp/"), example("job", "/dʒɒb/")],
    {
      voiced: true,
      contrast: contrast(
        "/tʃ/",
        "cheap",
        "/tʃiːp/",
        text("/dʒ/ is the voiced partner of /tʃ/.", "/dʒ/ là cặp hữu thanh của /tʃ/."),
      ),
      aliases: ["j", "jeep"],
    },
  ),

  sound(
    "m",
    "/m/",
    "consonant",
    "nasals",
    text(
      "Close both lips, keep the voice on and let the air resonate through the nose.",
      "Khép hai môi, giữ dây thanh rung và để luồng hơi cộng hưởng qua mũi.",
    ),
    [example("man", "/mæn/"), example("sum", "/sʌm/")],
    {
      voiced: true,
      contrast: contrast(
        "/n/",
        "sun",
        "/sʌn/",
        text(
          "/m/ closes the lips; /n/ uses the tongue behind the upper teeth.",
          "/m/ khép môi; /n/ dùng lưỡi chạm phía sau răng trên.",
        ),
      ),
    },
  ),
  sound(
    "n",
    "/n/",
    "consonant",
    "nasals",
    text(
      "Touch the tongue tip behind the upper teeth, keep the voice on and release air through the nose.",
      "Chạm đầu lưỡi phía sau răng trên, giữ dây thanh rung và để hơi thoát qua mũi.",
    ),
    [example("no", "/nəʊ/"), example("sin", "/sɪn/")],
    {
      voiced: true,
      contrast: contrast(
        "/ŋ/",
        "sing",
        "/sɪŋ/",
        text("/n/ uses the tongue tip; /ŋ/ uses the back of the tongue.", "/n/ dùng đầu lưỡi; /ŋ/ dùng phần sau lưỡi."),
      ),
    },
  ),
  sound(
    "ng",
    "/ŋ/",
    "consonant",
    "nasals",
    text(
      "Raise the back of the tongue to the soft palate and let voiced air escape through the nose. Do not add /ɡ/ unless the word has it.",
      "Nâng phần sau lưỡi chạm ngạc mềm và để hơi hữu thanh thoát qua mũi. Đừng tự thêm /ɡ/ nếu từ không có âm đó.",
    ),
    [example("sing", "/sɪŋ/"), example("long", "/lɒŋ/")],
    {
      voiced: true,
      contrast: contrast(
        "/n/",
        "sin",
        "/sɪn/",
        text(
          "Move the contact from the tongue tip for /n/ to the tongue back for /ŋ/.",
          "Chuyển điểm chạm từ đầu lưỡi ở /n/ sang phần sau lưỡi ở /ŋ/.",
        ),
      ),
      aliases: ["ng", "sing"],
    },
  ),

  sound(
    "l",
    "/l/",
    "consonant",
    "approximants",
    text(
      "Touch the tongue tip behind the upper teeth and let air pass around the sides of the tongue.",
      "Chạm đầu lưỡi phía sau răng trên và để hơi đi vòng qua hai bên lưỡi.",
    ),
    [example("light", "/laɪt/"), example("feel", "/fiːl/")],
    {
      voiced: true,
      contrast: contrast(
        "/r/",
        "right",
        "/raɪt/",
        text(
          "For /l/ the tongue tip touches; for English /r/ it normally does not.",
          "Với /l/ đầu lưỡi chạm; với /r/ tiếng Anh đầu lưỡi thường không chạm.",
        ),
      ),
    },
  ),
  sound(
    "r",
    "/r/",
    "consonant",
    "approximants",
    text(
      "Raise or curl the tongue toward the postalveolar area without touching it. Keep the voice on and avoid a trill.",
      "Nâng hoặc hơi cuộn lưỡi về vùng sau lợi nhưng không chạm. Giữ dây thanh rung và tránh rung lưỡi kiểu /r/ tiếng Việt.",
    ),
    [example("right", "/raɪt/"), example("red", "/red/")],
    {
      voiced: true,
      contrast: contrast(
        "/l/",
        "light",
        "/laɪt/",
        text(
          "Do not let the tongue tip make the firm contact used for /l/.",
          "Đừng để đầu lưỡi chạm chắc như khi phát /l/.",
        ),
      ),
      aliases: ["right", "red"],
    },
  ),
  sound(
    "y",
    "/j/",
    "consonant",
    "approximants",
    text(
      "Raise the front of the tongue toward the hard palate as if starting /iː/, then glide immediately into the vowel.",
      "Nâng phần trước lưỡi về ngạc cứng như khi bắt đầu /iː/, rồi lướt ngay vào nguyên âm sau.",
    ),
    [example("yes", "/jes/"), example("use", "/juːz/")],
    {
      voiced: true,
      contrast: contrast(
        "∅",
        "east",
        "/iːst/",
        text(
          "Keep a clear /j/ glide in words such as yes and young.",
          "Giữ âm lướt /j/ rõ trong các từ như yes và young.",
        ),
      ),
      aliases: ["yes", "y"],
    },
  ),
  sound(
    "w",
    "/w/",
    "consonant",
    "approximants",
    text(
      "Round the lips as for /uː/, keep the tongue back, then glide quickly into the following vowel.",
      "Tròn môi như chuẩn bị /uː/, giữ lưỡi phía sau rồi lướt nhanh vào nguyên âm tiếp theo.",
    ),
    [example("wine", "/waɪn/"), example("wet", "/wet/")],
    {
      voiced: true,
      contrast: contrast(
        "/v/",
        "vine",
        "/vaɪn/",
        text(
          "/w/ uses rounded lips with no lip-teeth friction; /v/ touches lower lip to upper teeth.",
          "/w/ tròn môi và không ma sát môi-răng; /v/ chạm môi dưới vào răng trên.",
        ),
      ),
      aliases: ["wine", "wet"],
    },
  ),
]);

export const IPA_FILTERS: readonly IpaFilter[] = Object.freeze(["all", "vowels", "diphthongs", "consonants"] as const);

export const IPA_LISTEN_PRACTICE: readonly IpaListenChallenge[] = Object.freeze([
  { word: "ship", ipa: "/ʃɪp/", answerId: "i-short", contrastId: "i-long", choices: ["i-short", "i-long", "e", "ae"] },
  {
    word: "sheep",
    ipa: "/ʃiːp/",
    answerId: "i-long",
    contrastId: "i-short",
    choices: ["i-short", "i-long", "u-short", "u-long"],
  },
  { word: "fan", ipa: "/fæn/", answerId: "f", contrastId: "v", choices: ["f", "v", "theta", "s"] },
  { word: "van", ipa: "/væn/", answerId: "v", contrastId: "f", choices: ["f", "v", "w", "b"] },
  { word: "thin", ipa: "/θɪn/", answerId: "theta", contrastId: "s", choices: ["theta", "s", "f", "eth"] },
  { word: "then", ipa: "/ðen/", answerId: "eth", contrastId: "theta", choices: ["theta", "eth", "z", "d"] },
  { word: "cheap", ipa: "/tʃiːp/", answerId: "ch", contrastId: "j", choices: ["ch", "j", "sh", "zh"] },
  { word: "jeep", ipa: "/dʒiːp/", answerId: "j", contrastId: "ch", choices: ["ch", "j", "sh", "z"] },
  {
    word: "full",
    ipa: "/fʊl/",
    answerId: "u-short",
    contrastId: "u-long",
    choices: ["u-short", "u-long", "uh", "o-short"],
  },
  {
    word: "fool",
    ipa: "/fuːl/",
    answerId: "u-long",
    contrastId: "u-short",
    choices: ["u-short", "u-long", "i-long", "aw-long"],
  },
]);

export const IPA_READ_PRACTICE: readonly IpaReadChallenge[] = Object.freeze([
  { prompt: "/ʃɪp/", answer: "ship", choices: ["ship", "sheep", "chip", "sip"] },
  { prompt: "/θɪn/", answer: "thin", choices: ["thin", "sin", "fin", "then"] },
  { prompt: "/kæt/", answer: "cat", choices: ["cat", "cut", "cart", "caught"] },
  { prompt: "/tʃiːp/", answer: "cheap", choices: ["cheap", "jeep", "sheep", "chip"] },
  { prompt: "/fʊl/", answer: "full", choices: ["full", "fool", "fall", "fill"] },
  { prompt: "/laɪt/", answer: "light", choices: ["light", "right", "late", "lot"] },
  { prompt: "/rəʊd/", answer: "road", choices: ["road", "loud", "red", "ride"] },
  { prompt: "/sɪŋ/", answer: "sing", choices: ["sing", "sin", "sink", "song"] },
]);

export function ipaSound(soundId: unknown): IpaSound | null {
  return IPA_SOUNDS.find((item) => item.id === String(soundId || "")) || null;
}

export function ipaGroup(groupId: unknown): IpaGroup | null {
  return IPA_GROUPS.find((item) => item.id === String(groupId || "")) || null;
}

export function filterIPASounds(filter: string = "all"): IpaSound[] {
  const value: IpaFilter = IPA_FILTERS.find((item) => item === filter) ?? "all";
  if (value === "all") return [...IPA_SOUNDS];
  if (value === "vowels") return IPA_SOUNDS.filter((item) => item.type === "vowel");
  if (value === "diphthongs") return IPA_SOUNDS.filter((item) => item.type === "diphthong");
  return IPA_SOUNDS.filter((item) => item.type === "consonant");
}

export function localizeIPAValue(value: string | Partial<LocalizedText> | null | undefined, locale = "en"): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  return locale === "vi" ? value.vi || value.en || "" : value.en || value.vi || "";
}
