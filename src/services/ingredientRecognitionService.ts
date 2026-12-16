
import { supabase } from "@/lib/supabase";
import { Ingredient } from "@/types";

type RecognitionResponse = {
  detectedFood: boolean;
  message: string;
  dish?: string;
  ingredients: {
    name: string;
    quantity: number | null;
    unit: string;
    confidence?: number;
  }[];
};

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onloadend = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Không thể đọc ảnh đã chọn."));
      }
    };

    reader.onerror = () => {
      reject(new Error("Không thể đọc ảnh đã chọn."));
    };

    reader.readAsDataURL(blob);
  });
}

export async function recognizeIngredients(
  imageUri: string,
  mimeType?: string,
): Promise<{ dish?: string; ingredients: Ingredient[] }> {
  // Read the selected image and convert it to a Base64 data URL.
  const imageResponse = await fetch(imageUri);

  if (!imageResponse.ok) {
    throw new Error("Không thể tải ảnh đã chọn.");
  }

  const blob = await imageResponse.blob();
  if (!blob.size || blob.size > 10 * 1024 * 1024) {
    throw new Error("Ảnh phải có dung lượng từ 1 byte đến 10 MB.");
  }

  const detectedMimeType =
    mimeType?.toLowerCase().split(";")[0] ||
    blob.type ||
    "image/jpeg";

  const allowedMimeTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
  ];

  if (!allowedMimeTypes.includes(detectedMimeType)) {
    throw new Error(
      "Vui lòng chọn ảnh định dạng JPG, PNG hoặc WebP.",
    );
  }

  const imageBase64 = (await readBlobAsDataUrl(blob)).split(",")[1];

  if (!imageBase64) {
    throw new Error("Không thể chuẩn bị ảnh để AI nhận diện.");
  }

  // Call the Supabase Edge Function.
  const { data, error } = await supabase.functions.invoke(
    "recognize-ingredients",
    {
      body: {
        imageBase64,
        mimeType: detectedMimeType,
      },
    },
  );

  if (error) {
    const response = "context" in error && error.context instanceof Response ? error.context : null;
    const errorBody = await response?.clone().json().catch(() => null);
    throw new Error(
      typeof errorBody?.error === "string"
        ? errorBody.error
        : "Không thể kết nối dịch vụ nhận diện ảnh. Vui lòng thử lại.",
    );
  }

  const result = data as RecognitionResponse | null;

  if (!result || !Array.isArray(result.ingredients)) {
    throw new Error("AI trả về kết quả nhận diện không hợp lệ.");
  }

  if (!result.detectedFood || (!result.dish && result.ingredients.length === 0)) {
    throw new Error(
      result.message || "Không nhận diện được nguyên liệu thực phẩm trong ảnh.",
    );
  }

  return {
    dish: result.dish,
    ingredients: result.ingredients.map((item, index) => ({
      id: `ai-${Date.now()}-${index}`,
      name: item.name,
      quantity: item.quantity ?? undefined,
      unit: item.unit || undefined,
      confidence: item.confidence,
    })),
  };
}
