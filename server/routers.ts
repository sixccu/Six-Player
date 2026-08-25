import { COOKIE_NAME } from "../shared/const.js";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { ENV } from "./_core/env";
import { z } from "zod";

let spotifyToken: { value: string; expiresAt: number } | null = null;

async function getSpotifyToken() {
  if (spotifyToken && spotifyToken.expiresAt > Date.now() + 30_000) return spotifyToken.value;
  if (!ENV.spotifyClientId || !ENV.spotifyClientSecret) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Spotify API is not configured" });
  }
  const credentials = Buffer.from(`${ENV.spotifyClientId}:${ENV.spotifyClientSecret}`).toString("base64");
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  if (!response.ok) {
    throw new TRPCError({ code: "BAD_GATEWAY", message: `Spotify authentication failed with HTTP ${response.status}` });
  }
  const body = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!body.access_token) throw new TRPCError({ code: "BAD_GATEWAY", message: "Spotify returned no access token" });
  spotifyToken = { value: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000 };
  return body.access_token;
}

const normalize = (value: string) => value
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, " ")
  .trim();

export const appRouter = router({
  system: systemRouter,
  spotify: router({
    getArtist: publicProcedure
      .input(z.object({ artist: z.string().trim().min(1).max(160), title: z.string().trim().max(200).optional() }))
      .query(async ({ input }) => {
        const token = await getSpotifyToken();
        const params = new URLSearchParams({ q: `artist:${input.artist}`, type: "artist", limit: "10" });
        const response = await fetch(`https://api.spotify.com/v1/search?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) {
          throw new TRPCError({ code: "BAD_GATEWAY", message: `Spotify artist search failed with HTTP ${response.status}` });
        }
        const body = (await response.json()) as {
          artists?: { items?: Array<{ id: string; name: string; href?: string; images?: Array<{ url: string; width?: number; height?: number }>; followers?: { total: number }; genres?: string[]; popularity?: number }> };
        };
        const requested = normalize(input.artist);
        const candidates = body.artists?.items ?? [];
        const result = candidates
          .map((artist) => ({ artist, score: normalize(artist.name) === requested ? 100 : normalize(artist.name).includes(requested) || requested.includes(normalize(artist.name)) ? 60 : 0 }))
          .sort((a, b) => b.score - a.score)[0]?.artist;
        if (!result) return null;
        return {
          id: result.id,
          name: result.name,
          imageUrl: result.images?.[0]?.url ?? null,
          followers: result.followers?.total ?? 0,
          genres: result.genres ?? [],
          popularity: result.popularity ?? 0,
          spotifyUrl: result.href ?? `https://open.spotify.com/artist/${result.id}`,
        };
      }),
  }),
  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
});

export type AppRouter = typeof appRouter;
