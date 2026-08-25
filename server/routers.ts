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

        const query = [input.title, input.artist].filter(Boolean).join(" ");
        const params = new URLSearchParams({
          part: "snippet",
          q: query,
          type: "video",
          maxResults: "1",
          videoEmbeddable: "true",
          videoSyndicated: "true",
          regionCode: "BR",
          relevanceLanguage: "pt",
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
        const result = body.items?.find((item) => item.id?.videoId);
        if (!result?.id?.videoId) return null;

        return {
          videoId: result.id.videoId,
          title: result.snippet?.title ?? input.title,
          channelTitle: result.snippet?.channelTitle ?? input.artist ?? "",
          thumbnailUrl: result.snippet?.thumbnails?.medium?.url ?? null,
          embedUrl: `https://www.youtube.com/embed/${result.id.videoId}?playsinline=1&origin=https%3A%2F%2Fone-music-player.local`,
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
