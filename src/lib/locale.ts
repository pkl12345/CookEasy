const vietnameseLabels: Record<string, string> = {
  "AI Cooking": "Nấu ăn cùng AI",
  "AI Cooking Assistant": "Trợ lý nấu ăn AI",
  "AI COOKING ASSISTANT": "TRỢ LÝ NẤU ĂN AI",
  "Any cuisine": "Mọi nền ẩm thực",
  "Any level": "Mọi mức độ",
  "Any region": "Mọi miền",
  "Any time": "Mọi thời gian",
  "20 min": "20 phút",
  "30 min": "30 phút",
  "45 min": "45 phút",
  "60 min": "60 phút",
  Asian: "Châu Á",
  Breakfast: "Bữa sáng",
  Central: "Miền Trung",
  Desserts: "Món tráng miệng",
  Dessert: "Món tráng miệng",
  Dinner: "Bữa tối",
  Drinks: "Đồ uống",
  Easy: "Dễ",
  "High protein": "Giàu đạm",
  Healthy: "Món lành mạnh",
  Hard: "Khó",
  Italian: "Ý",
  Lunch: "Bữa trưa",
  Mexican: "Mexico",
  Mild: "Cay nhẹ",
  Medium: "Trung bình",
  Mediterranean: "Địa Trung Hải",
  "Middle Eastern": "Trung Đông",
  "No restrictions": "Không hạn chế",
  "No spicy": "Không cay",
  Northern: "Miền Bắc",
  "Quick Meals": "Món nhanh",
  Salad: "Món trộn",
  Snack: "Món ăn vặt",
  Soup: "Món canh",
  Southern: "Miền Nam",
  Spicy: "Cay",
  "Under 25 min": "Dưới 25 phút",
  "Under 40 min": "Dưới 40 phút",
  Vegetarian: "Ăn chay",
  Vietnamese: "Việt Nam",
  All: "Tất cả",
  Cancel: "Hủy",
  High: "Nhiều",
  Low: "Ít",
  Various: "Đa dạng",
  Any: "Bất kỳ",
  Other: "Khác",
};

export function localizeLabel(value: string): string {
  return vietnameseLabels[value] ?? value;
}

export function localizeUnit(value: string): string {
  const units: Record<string, string> = {
    pcs: "cái",
    tbsp: "thìa canh",
    tsp: "thìa cà phê",
  };
  return units[value] ?? value;
}

export function normalizeVietnameseSearch(value: string): string {
  return value.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");
}
