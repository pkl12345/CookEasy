function authError(body: { error: string }, status: number) {
  return { ...body, status };
}

export async function authenticate(request: Request) {
  const authorization = request.headers.get("Authorization");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseKey =
    Deno.env.get("SUPABASE_ANON_KEY") ??
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
    request.headers.get("apikey");

  if (!authorization?.startsWith("Bearer ") || !supabaseUrl || !supabaseKey) {
    return authError({ error: "Cần đăng nhập để tạo công thức." }, 401);
  }

  let authResponse: Response;
  try {
    authResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      signal: AbortSignal.timeout(10_000),
      headers: {
        apikey: supabaseKey,
        Authorization: authorization,
      },
    });
  } catch {
    return authError({ error: "Không thể xác minh tài khoản. Vui lòng thử lại." }, 503);
  }

  if (!authResponse.ok) {
    return authError(
      {
        error:
          authResponse.status === 401 || authResponse.status === 403
            ? "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."
            : "Không thể xác minh tài khoản. Vui lòng thử lại.",
      },
      authResponse.status === 401 || authResponse.status === 403 ? 401 : 503,
    );
  }

  let userValue: unknown;
  try {
    userValue = await authResponse.json();
  } catch {
    return authError({ error: "Không thể xác minh tài khoản." }, 503);
  }

  if (!userValue || typeof userValue !== "object" || !("id" in userValue) || typeof userValue.id !== "string") {
    return authError({ error: "Phiên đăng nhập không hợp lệ." }, 401);
  }
  return { userId: userValue.id, authorization, supabaseUrl, supabaseKey };

}
