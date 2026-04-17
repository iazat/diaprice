"use client"

import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { PageHeader } from "@/components/layout/page-header"
import { Skeleton } from "@/components/ui/skeleton"

type CompanySettingsPayload = {
  logoUrl: string
  companyName: string
  legalName: string
  phone: string
  email: string
  website: string
  address: string
  contactPerson: string
  contactPosition: string
  requisitesText: string
  footerText: string
}

const emptyForm: CompanySettingsPayload = {
  logoUrl: "",
  companyName: "",
  legalName: "",
  phone: "",
  email: "",
  website: "",
  address: "",
  contactPerson: "",
  contactPosition: "",
  requisitesText: "",
  footerText: "",
}

/**
 * Owner form: load/save global company profile via API.
 */
export function CompanySettingsForm() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState<CompanySettingsPayload>(emptyForm)

  const load = useCallback(async () => {
    setLoading(true)
    const res = await fetch("/api/company-settings")
    if (!res.ok) {
      toast.error("Не удалось загрузить настройки")
      setLoading(false)
      return
    }
    const data = (await res.json()) as CompanySettingsPayload
    setForm({
      logoUrl: data.logoUrl ?? "",
      companyName: data.companyName ?? "",
      legalName: data.legalName ?? "",
      phone: data.phone ?? "",
      email: data.email ?? "",
      website: data.website ?? "",
      address: data.address ?? "",
      contactPerson: data.contactPerson ?? "",
      contactPosition: data.contactPosition ?? "",
      requisitesText: data.requisitesText ?? "",
      footerText: data.footerText ?? "",
    })
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function save() {
    setSaving(true)
    const res = await fetch("/api/company-settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    })
    const data = (await res.json().catch(() => ({}))) as { error?: string }
    if (!res.ok) {
      toast.error(data.error ?? "Ошибка сохранения")
      setSaving(false)
      return
    }
    toast.success("Сохранено")
    await load()
    setSaving(false)
  }

  function field<K extends keyof CompanySettingsPayload>(key: K, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Компания" description="Реквизиты и контакты для коммерческих предложений" />
        <Skeleton className="h-96 w-full max-w-2xl" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Компания" description="Реквизиты и контакты для коммерческих предложений" />

      <Card className="max-w-2xl">
        <CardHeader className="pb-4">
          <p className="text-sm text-muted-foreground">
            Эти данные общие для всех смет (текущая версия без отдельных шаблонов на смету).
          </p>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="space-y-2">
            <Label htmlFor="logoUrl">URL логотипа</Label>
            <Input id="logoUrl" value={form.logoUrl} onChange={(e) => field("logoUrl", e.target.value)} placeholder="https://…" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="companyName">Название компании</Label>
            <Input id="companyName" value={form.companyName} onChange={(e) => field("companyName", e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="legalName">Юридическое название</Label>
            <Input id="legalName" value={form.legalName} onChange={(e) => field("legalName", e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="phone">Телефон</Label>
              <Input id="phone" value={form.phone} onChange={(e) => field("phone", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" value={form.email} onChange={(e) => field("email", e.target.value)} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="website">Сайт</Label>
            <Input id="website" value={form.website} onChange={(e) => field("website", e.target.value)} placeholder="https://…" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="address">Адрес</Label>
            <Textarea id="address" rows={3} value={form.address} onChange={(e) => field("address", e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="contactPerson">Контактное лицо</Label>
              <Input id="contactPerson" value={form.contactPerson} onChange={(e) => field("contactPerson", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="contactPosition">Должность</Label>
              <Input id="contactPosition" value={form.contactPosition} onChange={(e) => field("contactPosition", e.target.value)} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="requisitesText">Реквизиты (текст)</Label>
            <Textarea id="requisitesText" rows={5} value={form.requisitesText} onChange={(e) => field("requisitesText", e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="footerText">Текст в подвале документа</Label>
            <Textarea id="footerText" rows={2} value={form.footerText} onChange={(e) => field("footerText", e.target.value)} />
          </div>
          <Button type="button" onClick={() => void save()} disabled={saving}>
            {saving ? "Сохранение…" : "Сохранить"}
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
