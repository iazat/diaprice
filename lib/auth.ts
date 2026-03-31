import NextAuth from "next-auth"
import CredentialsProvider from "next-auth/providers/credentials"
import bcrypt from "bcryptjs"
import { prisma } from "@/lib/prisma"

/**
 * Auth config with credentials login and role-aware session.
 * trustHost: обязателен при NODE_ENV=production на http://localhost (Docker Desktop) и за reverse proxy:
 * иначе @auth/core ставит trustHost=false и JWT/сессия не совпадают с Host → /dashboard «ломается».
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: { strategy: "jwt" },
  providers: [
    CredentialsProvider({
      name: "credentials",
      credentials: {
        login: { label: "Логин", type: "text" },
        password: { label: "Пароль", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.login || !credentials?.password) return null

        const user = await prisma.user.findUnique({
          where: { login: String(credentials.login) },
        })

        if (!user) return null
        const valid = await bcrypt.compare(String(credentials.password), user.password)
        if (!valid) return null

        return { id: user.id, name: user.name, role: user.role, login: user.login }
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.id = user.id
        token.role = (user as { role: string }).role
        token.login = (user as { login: string }).login
      }
      return token
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = String(token.id)
        session.user.role = String(token.role)
        session.user.login = String(token.login)
      }
      return session
    },
  },
  pages: { signIn: "/login" },
})
