import { COOKIE_NAME } from "../shared/const.js";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { ENV } from "./_core/env";
import { z } from "zod";

const youtubeCache = new Map<string, { value: YouTubeVideo | null; expiresAt: number }>();
const YOUTUBE_CACHE_TTL = 1000 * 60 * 60 * 24 * 30;

type YouTubeVideo = {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string | null;
  embedUrl: string;
  watchUrl: string;
};

const normalize = (value: string) => value
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, " ")
  .trim();

export const appRouter = router({
  system: systemRouter,
  youtube: router({
    searchTrack: publicProcedure
      .input(z.object({ query: z.string().trim().min(1).max(240) }))
      .query(async ({ input }) => {
        const cacheKey = normalize(input.query);
        const cached = youtubeCache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) return cached.value;
        if (!ENV.youtubeDataApiKey) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "YouTube Data API is not configured" });
        }

        const params = new URLSearchParams({
          part: "snippet",
          q: input.query,
          type: "video",
          maxResults: "5",
          videoEmbeddable: "true",
          videoSyndicated: "true",
          key: ENV.youtubeDataApiKey,
        });
        const response = await fetch(`https://www.googleapis.com/youtube/v3/search?${params.toString()}`);
        if (!response.ok) {
          throw new TRPCError({ code: "BAD_GATEWAY", message: `YouTube search failed with HTTP ${response.status}` });
        }
        type SearchItem = {
          id?: { videoId?: string };
          snippet?: {
            title?: string;
            channelTitle?: string;
            thumbnails?: {
              high?: { url?: string };
              medium?: { url?: string };
              default?: { url?: string };
            };
          };
        };
        const body = (await response.json()) as { items?: SearchItem[] };
        const requested = normalize(input.query);
        const result = (body.items ?? [])
          .filter((item) => Boolean(item.id?.videoId))
          .map((item) => {
            const title = item.snippet?.title ?? "";
            const normalizedTitle = normalize(title);
            const words = requested.split(" ").filter((word) => word.length > 2);
            const matchedWords = words.filter((word) => normalizedTitle.includes(word)).length;
            const score = matchedWords * 10 + (normalizedTitle === requested ? 100 : 0);
            return { item, score };
          })
          .sort((a, b) => b.score - a.score)[0]?.item;

        const videoId = result?.id?.videoId;
        const value = videoId ? {
          videoId,
          title: result.snippet?.title ?? input.query,
          channelTitle: result.snippet?.channelTitle ?? "YouTube",
          thumbnailUrl: result.snippet?.thumbnails?.high?.url ?? result.snippet?.thumbnails?.medium?.url ?? result.snippet?.thumbnails?.default?.url ?? null,
          embedUrl: `https://www.youtube.com/embed/${videoId}?playsinline=1&rel=0&modestbranding=1`,
          watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
        } : null;
        youtubeCache.set(cacheKey, { value, expiresAt: Date.now() + YOUTUBE_CACHE_TTL });
        return value;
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
