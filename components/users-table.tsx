"use client"

import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"

type UserRow = { id: string; name: string; login: string; role: string; createdAt: string }

/**
 * User management table for owner.
 */
export function UsersTable({ users }: { users: UserRow[] }) {
  const [rows, setRows] = useState(users)
  return (
    <div className="space-y-2">
      {rows.map((user) => (
        <div key={user.id} className="border rounded p-3 flex items-center justify-between">
          <div className="text-sm">
            {user.name} · {user.login} · {user.role}
          </div>
          <Button
            variant="destructive"
            size="sm"
            onClick={async () => {
              const response = await fetch(`/api/users/${user.id}`, { method: "DELETE" })
              if (!response.ok) {
                toast.error("Не удалось удалить пользователя")
                return
              }
              setRows((prev) => prev.filter((row) => row.id !== user.id))
              toast.success("Пользователь удалён")
            }}
          >
            Удалить
          </Button>
        </div>
      ))}
    </div>
  )
}
