# CookEasy AI integration guide

## AI recipe generation

Recipe generation runs through the authenticated Supabase Edge Function
`generate-recipes`. The app calls it via `src/services/aiRecipeService.ts`; the
function validates the request and response and calls Gemini server-side.

The function requires a signed-in Supabase user. It accepts ingredients,
servings, maximum cooking time, difficulty, cuisine, region, taste preferences,
dietary preferences, and the user's special requirements.

### Configure and deploy

1. Create a Gemini API key in Google AI Studio.
2. In the Supabase Dashboard, open **Edge Functions → Secrets** and add
   `GEMINI_API_KEY`. Optionally add `GEMINI_MODEL`; the default is
   `gemini-3.5-flash-lite`.
3. Link this repository to the Supabase project with the Supabase CLI, then
   deploy from the repository root:

   ```text
   supabase link --project-ref <your-project-ref>
   supabase functions deploy generate-recipes
   ```

4. Ensure the app has `EXPO_PUBLIC_SUPABASE_URL` and
   `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` configured.

Never put `GEMINI_API_KEY` in the app, source control, or an `EXPO_PUBLIC_*`
variable. The function's `verify_jwt` setting is enabled, and it also verifies
the user with Supabase Auth.

The function returns up to three Vietnamese recipes in the app's recipe shape.
It rejects generated recipes that introduce ingredients not present in the
request, exceed the requested time, or do not match servings/difficulty.
AI-generated recipes are suggestions, not medical or allergy-safety guarantees;
users must verify packaged-product labels and preparation practices.

## Other services

`src/services/contracts.ts` defines the app service interfaces. Mock recipe
listing and ingredient recognition remain in `src/services/mockServices.ts`.
Ingredient image recognition invokes a separate `recognize-ingredients` Edge
Function.

Favorites currently persist with AsyncStorage. Move them to a user-owned
Supabase table when cross-device synchronization is required, while retaining
AsyncStorage as an optional cache.
