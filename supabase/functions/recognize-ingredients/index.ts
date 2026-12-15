const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const allowedMimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const maxImageBytes = 10 * 1024 * 1024;
const maxRequestBytes = Math.ceil(maxImageBytes * 4 / 3) + 1_024;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: corsHeaders,
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRecognitionResult(value: unknown): value is Record<string, unknown> {
  if (
    !isRecord(value) ||
    typeof value.detectedFood !== "boolean" ||
    typeof value.message !== "string" ||
    !Array.isArray(value.ingredients)
  ) {
    return false;
  }

  return value.ingredients.every((ingredient) => {
    if (
      !isRecord(ingredient) ||
      typeof ingredient.name !== "string" ||
      typeof ingredient.unit !== "string" ||
      typeof ingredient.confidence !== "number" ||
      !Number.isFinite(ingredient.confidence) ||
      ingredient.confidence < 0 ||
      ingredient.confidence > 1
    ) {
      return false;
    }

    return ingredient.quantity === null || typeof ingredient.quantity === "number";
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Phương thức yêu cầu không được hỗ trợ." }, 405);
  }

  const modelApiUrl = Deno.env.get("INGREDIENT_MODEL_API_URL");
  const modelApiToken = Deno.env.get("INGREDIENT_MODEL_API_TOKEN");
  if (!modelApiUrl || !modelApiToken) {
    return jsonResponse({ error: "Dịch vụ nhận diện nguyên liệu chưa được cấu hình." }, 503);
  }

  let predictUrl: URL;
  try {
    predictUrl = new URL("/predict", modelApiUrl);
  } catch {
    return jsonResponse({ error: "Địa chỉ dịch vụ nhận diện chưa hợp lệ." }, 503);
  }
  if (predictUrl.protocol !== "https:") {
    return jsonResponse({ error: "Dịch vụ nhận diện phải sử dụng HTTPS." }, 503);
  }

  let bodyText: string;
  try {
    bodyText = await request.text();
  } catch {
    return jsonResponse({ error: "Không thể đọc nội dung yêu cầu." }, 400);
  }

  if (new TextEncoder().encode(bodyText).byteLength > maxRequestBytes) {
    return jsonResponse({ error: "Ảnh vượt quá dung lượng cho phép." }, 413);
  }

  let body: unknown;
  try {
    body = JSON.parse(bodyText);
  } catch {
    return jsonResponse({ error: "Nội dung yêu cầu không phải JSON hợp lệ." }, 400);
  }

  if (
    !isRecord(body) ||
    typeof body.imageBase64 !== "string" ||
    typeof body.mimeType !== "string" ||
    !allowedMimeTypes.has(body.mimeType)
  ) {
    return jsonResponse({ error: "Ảnh hoặc định dạng ảnh không hợp lệ." }, 400);
  }

  let binaryImage: string;
  try {
    binaryImage = atob(body.imageBase64);
  } catch {
    return jsonResponse({ error: "Dữ liệu ảnh không hợp lệ." }, 400);
  }

  if (binaryImage.length === 0 || binaryImage.length > maxImageBytes) {
    return jsonResponse({ error: "Ảnh rỗng hoặc vượt quá dung lượng cho phép." }, 413);
  }

  const imageBytes = Uint8Array.from(binaryImage, (character) => character.charCodeAt(0));
  const formData = new FormData();
  formData.append(
    "file",
    new Blob([imageBytes], { type: body.mimeType }),
    "ingredient-image",
  );

  let modelResponse: Response;
  try {
    modelResponse = await fetch(predictUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${modelApiToken}`,
      },
      body: formData,
    });
  } catch {
    console.error("Ingredient model API could not be reached.");
    return jsonResponse({ error: "Không thể kết nối dịch vụ nhận diện nguyên liệu." }, 502);
  }

  if (!modelResponse.ok) {
    console.error("Ingredient model API failed with status", modelResponse.status);
    return jsonResponse({ error: "Model không thể xử lý ảnh này. Vui lòng thử lại." }, 502);
  }

  let result: unknown;
  try {
    result = await modelResponse.json();
  } catch {
    return jsonResponse({ error: "Model trả về dữ liệu không hợp lệ." }, 502);
  }

  if (!isRecognitionResult(result)) {
    return jsonResponse({ error: "Model trả về dữ liệu không hợp lệ." }, 502);
  }

  return jsonResponse(result);
});
