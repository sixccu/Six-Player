import { describe, expect, it } from "vitest";

describe("Spotify credentials", () => {
  it("obtains a client-credentials token without exposing secrets", async () => {
    const clientId = process.env.SPOTIFY_CLIENT_ID;
    const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;

    expect(clientId).toBeTruthy();
    expect(clientSecret).toBeTruthy();

    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const response = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
    });

    expect(response.status).toBe(200);
    const payload = (await response.json()) as { access_token?: string; token_type?: string };
    expect(payload.access_token).toBeTruthy();
    expect(payload.token_type?.toLowerCase()).toBe("bearer");
  }, 15_000);
});
