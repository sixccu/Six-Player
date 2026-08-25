import { COOKIE_NAME } from "../shared/const.js";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { ENV } from "./_core/env";
import { z } from "zod";

export const appRouter = router({
  // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
  youtube: router({
    searchVideo: publicProcedure
      .input(
        z.object({
          title: z.string().trim().min(1).max(200),
          artist: z.string().trim().max(120).optional(),
        }),
      )
      .query(async ({ input }) => {
        if (!ENV.youtubeDataApiKey) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "YouTube Data API is not configured",
          });
        }

        const normalize = (value: string) => value
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, " ")
          .trim();
        const normalizedTitle = normalize(input.title);
        const normalizedArtist = normalize(input.artist ?? "");
        const titleTokens = normalizedTitle.split(/\s+/).filter((token) => token.length > 1);
        const artistTokens = normalizedArtist.split(/\s+/).filter((token) => token.length > 1);
        const query = [input.title, input.artist].filter(Boolean).join(" ");
        const params = new URLSearchParams({
          part: "snippet",
          q: query,
          type: "video",
          maxResults: "10",
          order: "relevance",
          videoEmbeddable: "true",
          videoSyndicated: "true",
          regionCode: "BR",
          key: ENV.youtubeDataApiKey,
        });
        const response = await fetch(
          `https://www.googleapis.com/youtube/v3/search?${params.toString()}`,
        );
        if (!response.ok) {
          throw new TRPCError({
            code: "BAD_GATEWAY",
            message: `YouTube search failed with HTTP ${response.status}`,
          });
        }

        const body = (await response.json()) as {
          items?: Array<{
            id?: { videoId?: string };
            snippet?: { title?: string; channelTitle?: string; thumbnails?: { medium?: { url?: string } } };
          }>;
        };
        const excludedTerms = ["reaction", "karaoke", "cover", "remix", "instrumental", "nightcore", "slowed", "sped up", "speed up", "8d audio"];
        const preferredTerms = ["official", "lyrics", "lyric video", "official audio", "music video"];
        const candidates = (body.items ?? [])
          .filter((item) => Boolean(item.id?.videoId))
          .map((item) => {
            const candidateTitle = normalize(item.snippet?.title ?? "");
            const candidateChannel = normalize(item.snippet?.channelTitle ?? "");
            const titleMatches = titleTokens.filter((token) => candidateTitle.includes(token)).length;
            const artistMatches = artistTokens.filter((token) => candidateTitle.includes(token) || candidateChannel.includes(token)).length;
            const exactTitleBonus = normalizedTitle && candidateTitle.includes(normalizedTitle) ? 50 : 0;
            const exactArtistBonus = normalizedArtist && (candidateTitle.includes(normalizedArtist) || candidateChannel.includes(normalizedArtist)) ? 42 : 0;
            const titleCoverage = titleTokens.length ? (titleMatches / titleTokens.length) * 18 : 0;
            const artistCoverage = artistTokens.length ? (artistMatches / artistTokens.length) * 14 : 0;
            const preferredBonus = preferredTerms.some((term) => candidateTitle.includes(term)) ? 3 : 0;
            const excludedPenalty = excludedTerms.reduce((total, term) => total + (candidateTitle.includes(term) ? 18 : 0), 0);
            const hasEnoughTitle = titleTokens.length === 0 || titleMatches >= Math.max(1, Math.ceil(titleTokens.length * 0.75));
            const hasArtistMatch = artistTokens.length === 0 || artistMatches > 0;
            return {
              item,
              score: exactTitleBonus + exactArtistBonus + titleCoverage + artistCoverage + preferredBonus - excludedPenalty,
              isMatch: hasEnoughTitle && hasArtistMatch,
            };
          })
          .filter((candidate) => candidate.isMatch)
          .sort((left, right) => right.score - left.score);
        const result = candidates[0]?.item;
        if (!result?.id?.videoId) return null;

        return {
          videoId: result.id.videoId,
          title: result.snippet?.title ?? input.title,
          channelTitle: result.snippet?.channelTitle ?? input.artist ?? "",
          thumbnailUrl: result.snippet?.thumbnails?.medium?.url ?? null,
          embedUrl: `https://www.youtube.com/embed/${result.id.videoId}?playsinline=1&rel=0&modestbranding=1&enablejsapi=1`,
        };
      }),
  }),

  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  // TODO: add feature routers here, e.g.
  // todo: router({
  //   list: protectedProcedure.query(({ ctx }) =>
  //     db.getUserTodos(ctx.user.id)
  //   ),
  // }),
});

export type AppRouter = typeof appRouter;
