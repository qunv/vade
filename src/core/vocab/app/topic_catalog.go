package app

import "vade.dev/core/vocab/model"

type topicDefinition struct {
	Slug                string
	SourceLanguage      model.LanguageCode
	TranslationLanguage model.LanguageCode
	Entries             []model.TopicEntry
}

var curatedTopics = []topicDefinition{
	{
		Slug:           "everyday",
		SourceLanguage: "en", TranslationLanguage: "vi",
		Entries: []model.TopicEntry{
			{ID: "afford", Text: "afford", Meaning: "có đủ khả năng chi trả", PartOfSpeech: "verb", ItemType: model.ItemTypeWord},
			{ID: "available", Text: "available", Meaning: "có sẵn; rảnh", PartOfSpeech: "adjective", ItemType: model.ItemTypeWord},
			{ID: "borrow", Text: "borrow", Meaning: "mượn", PartOfSpeech: "verb", ItemType: model.ItemTypeWord},
			{ID: "convenient", Text: "convenient", Meaning: "thuận tiện", PartOfSpeech: "adjective", ItemType: model.ItemTypeWord},
			{ID: "depend", Text: "depend", Meaning: "phụ thuộc", PartOfSpeech: "verb", ItemType: model.ItemTypeWord},
			{ID: "hesitate", Text: "hesitate", Meaning: "do dự", PartOfSpeech: "verb", ItemType: model.ItemTypeWord},
			{ID: "notice", Text: "notice", Meaning: "nhận thấy; thông báo", PartOfSpeech: "verb", ItemType: model.ItemTypeWord},
			{ID: "prefer", Text: "prefer", Meaning: "thích hơn", PartOfSpeech: "verb", ItemType: model.ItemTypeWord},
			{ID: "remind", Text: "remind", Meaning: "nhắc nhở", PartOfSpeech: "verb", ItemType: model.ItemTypeWord},
			{ID: "schedule", Text: "schedule", Meaning: "lịch trình; lên lịch", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
		},
	},
	{
		Slug:           "work",
		SourceLanguage: "en", TranslationLanguage: "vi",
		Entries: []model.TopicEntry{
			{ID: "agenda", Text: "agenda", Meaning: "chương trình nghị sự", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "clarify", Text: "clarify", Meaning: "làm rõ", PartOfSpeech: "verb", ItemType: model.ItemTypeWord},
			{ID: "coordinate", Text: "coordinate", Meaning: "phối hợp", PartOfSpeech: "verb", ItemType: model.ItemTypeWord},
			{ID: "deadline", Text: "deadline", Meaning: "hạn chót", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "efficient", Text: "efficient", Meaning: "hiệu quả", PartOfSpeech: "adjective", ItemType: model.ItemTypeWord},
			{ID: "feedback", Text: "feedback", Meaning: "phản hồi", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "negotiate", Text: "negotiate", Meaning: "đàm phán", PartOfSpeech: "verb", ItemType: model.ItemTypeWord},
			{ID: "outcome", Text: "outcome", Meaning: "kết quả", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "prioritize", Text: "prioritize", Meaning: "ưu tiên", PartOfSpeech: "verb", ItemType: model.ItemTypeWord},
			{ID: "stakeholder", Text: "stakeholder", Meaning: "bên liên quan", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
		},
	},
	{
		Slug:           "travel",
		SourceLanguage: "en", TranslationLanguage: "vi",
		Entries: []model.TopicEntry{
			{ID: "accommodation", Text: "accommodation", Meaning: "chỗ ở", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "departure", Text: "departure", Meaning: "sự khởi hành", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "destination", Text: "destination", Meaning: "điểm đến", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "explore", Text: "explore", Meaning: "khám phá", PartOfSpeech: "verb", ItemType: model.ItemTypeWord},
			{ID: "itinerary", Text: "itinerary", Meaning: "lịch trình chuyến đi", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "luggage", Text: "luggage", Meaning: "hành lý", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "reservation", Text: "reservation", Meaning: "đặt chỗ", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "sightseeing", Text: "sightseeing", Meaning: "tham quan", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "transfer", Text: "transfer", Meaning: "chuyển tuyến; trung chuyển", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "crowded", Text: "crowded", Meaning: "đông đúc", PartOfSpeech: "adjective", ItemType: model.ItemTypeWord},
		},
	},
	{
		Slug:           "technology",
		SourceLanguage: "en", TranslationLanguage: "vi",
		Entries: []model.TopicEntry{
			{ID: "bandwidth", Text: "bandwidth", Meaning: "băng thông", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "cache", Text: "cache", Meaning: "bộ nhớ đệm", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "credential", Text: "credential", Meaning: "thông tin xác thực", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "dependency", Text: "dependency", Meaning: "phần phụ thuộc", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "deploy", Text: "deploy", Meaning: "triển khai", PartOfSpeech: "verb", ItemType: model.ItemTypeWord},
			{ID: "encrypt", Text: "encrypt", Meaning: "mã hóa", PartOfSpeech: "verb", ItemType: model.ItemTypeWord},
			{ID: "integration", Text: "integration", Meaning: "sự tích hợp", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "latency", Text: "latency", Meaning: "độ trễ", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "outage", Text: "outage", Meaning: "sự cố gián đoạn", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "scalable", Text: "scalable", Meaning: "có khả năng mở rộng", PartOfSpeech: "adjective", ItemType: model.ItemTypeWord},
		},
	},
	{
		Slug:           "news",
		SourceLanguage: "en", TranslationLanguage: "vi",
		Entries: []model.TopicEntry{
			{ID: "claim", Text: "claim", Meaning: "tuyên bố; khẳng định", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "controversy", Text: "controversy", Meaning: "tranh cãi", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "coverage", Text: "coverage", Meaning: "sự đưa tin", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "evidence", Text: "evidence", Meaning: "bằng chứng", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "headline", Text: "headline", Meaning: "tiêu đề tin", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "impact", Text: "impact", Meaning: "tác động", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "policy", Text: "policy", Meaning: "chính sách", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "source", Text: "source", Meaning: "nguồn tin", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "survey", Text: "survey", Meaning: "khảo sát", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "trend", Text: "trend", Meaning: "xu hướng", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
		},
	},
	{
		Slug:           "feelings",
		SourceLanguage: "en", TranslationLanguage: "vi",
		Entries: []model.TopicEntry{
			{ID: "anxious", Text: "anxious", Meaning: "lo lắng", PartOfSpeech: "adjective", ItemType: model.ItemTypeWord},
			{ID: "confident", Text: "confident", Meaning: "tự tin", PartOfSpeech: "adjective", ItemType: model.ItemTypeWord},
			{ID: "curious", Text: "curious", Meaning: "tò mò", PartOfSpeech: "adjective", ItemType: model.ItemTypeWord},
			{ID: "disappointed", Text: "disappointed", Meaning: "thất vọng", PartOfSpeech: "adjective", ItemType: model.ItemTypeWord},
			{ID: "embarrassed", Text: "embarrassed", Meaning: "xấu hổ; ngượng", PartOfSpeech: "adjective", ItemType: model.ItemTypeWord},
			{ID: "frustrated", Text: "frustrated", Meaning: "bực bội; nản lòng", PartOfSpeech: "adjective", ItemType: model.ItemTypeWord},
			{ID: "grateful", Text: "grateful", Meaning: "biết ơn", PartOfSpeech: "adjective", ItemType: model.ItemTypeWord},
			{ID: "motivated", Text: "motivated", Meaning: "có động lực", PartOfSpeech: "adjective", ItemType: model.ItemTypeWord},
			{ID: "overwhelmed", Text: "overwhelmed", Meaning: "quá tải; choáng ngợp", PartOfSpeech: "adjective", ItemType: model.ItemTypeWord},
			{ID: "relieved", Text: "relieved", Meaning: "nhẹ nhõm", PartOfSpeech: "adjective", ItemType: model.ItemTypeWord},
		},
	},
	{
		Slug:           "academic",
		SourceLanguage: "en", TranslationLanguage: "vi",
		Entries: []model.TopicEntry{
			{ID: "analyze", Text: "analyze", Meaning: "phân tích", PartOfSpeech: "verb", ItemType: model.ItemTypeWord},
			{ID: "approach", Text: "approach", Meaning: "cách tiếp cận", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "assess", Text: "assess", Meaning: "đánh giá", PartOfSpeech: "verb", ItemType: model.ItemTypeWord},
			{ID: "consequence", Text: "consequence", Meaning: "hệ quả", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "establish", Text: "establish", Meaning: "thiết lập; xác lập", PartOfSpeech: "verb", ItemType: model.ItemTypeWord},
			{ID: "factor", Text: "factor", Meaning: "yếu tố", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "indicate", Text: "indicate", Meaning: "chỉ ra; cho thấy", PartOfSpeech: "verb", ItemType: model.ItemTypeWord},
			{ID: "relevant", Text: "relevant", Meaning: "có liên quan", PartOfSpeech: "adjective", ItemType: model.ItemTypeWord},
			{ID: "significant", Text: "significant", Meaning: "đáng kể; quan trọng", PartOfSpeech: "adjective", ItemType: model.ItemTypeWord},
			{ID: "whereas", Text: "whereas", Meaning: "trong khi; trái lại", PartOfSpeech: "conjunction", ItemType: model.ItemTypeWord},
		},
	},
	{
		Slug:           "wellbeing",
		SourceLanguage: "en", TranslationLanguage: "vi",
		Entries: []model.TopicEntry{
			{ID: "balanced", Text: "balanced", Meaning: "cân bằng", PartOfSpeech: "adjective", ItemType: model.ItemTypeWord},
			{ID: "fatigue", Text: "fatigue", Meaning: "sự mệt mỏi", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "maintain", Text: "maintain", Meaning: "duy trì", PartOfSpeech: "verb", ItemType: model.ItemTypeWord},
			{ID: "prevent", Text: "prevent", Meaning: "ngăn ngừa", PartOfSpeech: "verb", ItemType: model.ItemTypeWord},
			{ID: "recover", Text: "recover", Meaning: "hồi phục", PartOfSpeech: "verb", ItemType: model.ItemTypeWord},
			{ID: "stress", Text: "stress", Meaning: "căng thẳng", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "symptom", Text: "symptom", Meaning: "triệu chứng", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "treatment", Text: "treatment", Meaning: "sự điều trị", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "wellbeing", Text: "wellbeing", Meaning: "sức khỏe và trạng thái an lành", PartOfSpeech: "noun", ItemType: model.ItemTypeWord},
			{ID: "improve", Text: "improve", Meaning: "cải thiện", PartOfSpeech: "verb", ItemType: model.ItemTypeWord},
		},
	},
}
