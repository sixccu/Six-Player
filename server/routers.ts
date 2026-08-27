import { COOKIE_NAME } from "../shared/const.js";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  wallpapers: router({
    list: publicProcedure.query(() => [
      {
        id: "crystal-prism-blue",
        name: "Cristais Prismáticos Azuis",
        imageUrl: "https://files.manuscdn.com/user_upload_by_module/session_file/310519663893537607/SGMMdhLDylAOsWXn.png",
        themeColor: "#0f7188",
      },
    ]),
  }),
});

export type AppRouter = typeof appRouter;
