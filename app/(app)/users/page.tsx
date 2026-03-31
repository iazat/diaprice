"use client"

import { useEffect, useState } from "react"
import { Eye, EyeOff, UserPlus, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Card, CardContent } from "@/components/ui/card"
import { PageHeader } from "@/components/layout/page-header"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog"

type UserRow = {
  id: string
  name: string
  login: string
  role: "owner" | "manager"
  createdAt: string
  _count: { estimates: number }
}

/**
 * Owner-only users management page with create/delete actions.
 */
export default function UsersPage() {
  const [loading, setLoading] = useState(true)
  const [users, setUsers] = useState<UserRow[]>([])
  const [me, setMe] = useState<{ id: string } | null>(null)
  const [open, setOpen] = useState(false)
  const [showPass, setShowPass] = useState(false)
  const [form, setForm] = useState({ name: "", login: "", role: "manager", password: "" })

  async function loadUsers() {
    setLoading(true)
    const response = await fetch("/api/users")
    if (response.ok) setUsers(await response.json())
    setLoading(false)
  }

  useEffect(() => {
    async function boot() {
      const meRes = await fetch("/api/me")
      if (meRes.ok) setMe(await meRes.json())
      await loadUsers()
    }
    void boot()
  }, [])

  async function createUser() {
    const name = form.name.trim()
    const login = form.login.trim().toLowerCase()
    if (!name || !login || !form.password || !form.role) {
      toast.error("Заполните все поля")
      return
    }
    if (form.password.length < 6) {
      toast.error("Пароль должен быть не короче 6 символов")
      return
    }
    const response = await fetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, login, role: form.role, password: form.password }),
    })
    const data = await response.json()
    if (!response.ok) {
      toast.error(data.error ?? "Ошибка создания пользователя")
      return
    }
    toast.success("Пользователь создан")
    setOpen(false)
    setForm({ name: "", login: "", role: "manager", password: "" })
    await loadUsers()
  }

  async function deleteUser(id: string, name: string) {
    const response = await fetch(`/api/users/${id}`, { method: "DELETE" })
    if (!response.ok) {
      const data = await response.json().catch(() => ({}))
      toast.error(data.error ?? "Ошибка удаления пользователя")
      return
    }
    toast.success(`Пользователь ${name} удалён`)
    await loadUsers()
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Пользователи" description="Учётные записи менеджеров и владельца">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button>
              <UserPlus className="mr-2 h-4 w-4" />
              Добавить пользователя
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Новый пользователь</DialogTitle>
              <DialogDescription>Логин и пароль для входа в систему смет.</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <Input placeholder="Имя" value={form.name} onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))} />
              <Input placeholder="Логин" value={form.login} onChange={(event) => setForm((prev) => ({ ...prev, login: event.target.value.toLowerCase().trimStart() }))} />
              <Select value={form.role} onValueChange={(value) => value && setForm((prev) => ({ ...prev, role: value }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="manager">manager</SelectItem>
                  <SelectItem value="owner">owner</SelectItem>
                </SelectContent>
              </Select>
              <div className="relative">
                <Input
                  type={showPass ? "text" : "password"}
                  placeholder="Пароль"
                  value={form.password}
                  onChange={(event) => setForm((prev) => ({ ...prev, password: event.target.value }))}
                />
                <button type="button" className="absolute right-2 top-2 rounded p-1 text-muted-foreground hover:bg-muted" onClick={() => setShowPass((prev) => !prev)}>
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <Button className="w-full" onClick={createUser}>Создать</Button>
            </div>
          </DialogContent>
        </Dialog>
      </PageHeader>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Имя</TableHead>
            <TableHead>Логин</TableHead>
            <TableHead>Роль</TableHead>
            <TableHead>Кол-во смет</TableHead>
            <TableHead>Дата создания</TableHead>
            <TableHead>Действия</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading
            ? Array.from({ length: 5 }).map((_, index) => (
                <TableRow key={index}>
                  <TableCell colSpan={6}><Skeleton className="h-10 w-full" /></TableCell>
                </TableRow>
              ))
            : users.map((user) => (
                <TableRow key={user.id}>
                  <TableCell>{user.name}</TableCell>
                  <TableCell className="font-mono">{user.login}</TableCell>
                  <TableCell><Badge variant={user.role === "owner" ? "default" : "secondary"}>{user.role === "owner" ? "Владелец" : "Менеджер"}</Badge></TableCell>
                  <TableCell>{user._count.estimates}</TableCell>
                  <TableCell>{new Date(user.createdAt).toLocaleDateString("ru-RU")}</TableCell>
                  <TableCell>
                      <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="outline" size="sm" disabled={me?.id === user.id}>
                          <Trash2 className="mr-2 h-4 w-4" />
                          Удалить
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Удалить пользователя?</AlertDialogTitle>
                          <AlertDialogDescription>
                            «{user.name}» потеряет доступ. Его сметы останутся.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Отмена</AlertDialogCancel>
                          <AlertDialogAction onClick={() => deleteUser(user.id, user.name)}>Удалить</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
