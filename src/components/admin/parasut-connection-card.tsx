import { checkParasutConnectionAction } from "@/app/admin/faturalar/actions";
import {
  disconnectParasutAction,
  saveParasutSettingsAction,
} from "@/app/admin/faturalar/parasut-actions";
import type {
  BranchConnectionView,
  ConnectionsView,
} from "@/lib/invoice/oauth";
import { PASSWORD_GRANT_ENDS_LABEL } from "@/lib/invoice/oauth-core";

import {
  ActionButton,
  ActionForm,
  FormFieldError,
  FormMessage,
  SubmitButton,
} from "./action-form";
import { Field, formatDateTime, TextInput } from "./forms";
import { CopyValueButton, ParasutConnectButton } from "./parasut-connection";
import { Badge, CODE_STYLE, ConfirmButton, Section } from "./ui";

// Faturalar › "Paraşüt bağlantısı" (docs/EARSIV.md §1): each branch's own
// Paraşüt account, connected once with OAuth; which account that branch's
// invoices are cut with right now; and the return address DevHub asks for.
// Server-safe; the two controls that need the browser are client components
// with plain props. Nothing here receives a secret or a token: the view
// (oauth.ts `connectionsView`) carries "a secret is on file", never it.

function StatusBadge({ b }: { b: BranchConnectionView }) {
  if (b.connected) {
    return (
      <Badge tone="success" dot>
        Bağlı
      </Badge>
    );
  }
  if (!b.using.ok) {
    return (
      <Badge tone="danger" dot>
        Bağlı değil
      </Badge>
    );
  }
  if (b.using.via === "password") {
    return (
      <Badge tone="warning" dot>
        Eski şifreli giriş
      </Badge>
    );
  }
  return (
    <Badge tone="info" dot>
      Ana şubenin hesabı
    </Badge>
  );
}

/** The top line: what the closing date means for this deployment today. */
function DeadlineNote({ view }: { view: ConnectionsView }) {
  const onPassword = view.branches.some(
    (b) => b.using.ok && b.using.via === "password",
  );
  const blocked = view.branches.some((b) => !b.using.ok);
  if (!onPassword && !blocked) {
    return (
      <p className="text-sm text-[var(--admin-text-soft)]">
        Faturalar bağlı Paraşüt hesabıyla kesiliyor; eski şifreli girişin{" "}
        {PASSWORD_GRANT_ENDS_LABEL}&apos;da kapanması bu siteyi etkilemez.
      </p>
    );
  }
  const left =
    view.daysLeft > 0
      ? `${view.daysLeft} gün kaldı`
      : view.daysLeft === 0
        ? "bugün"
        : "kapandı";
  return (
    <p
      role="alert"
      className="rounded-lg bg-[var(--admin-warning-soft)] px-3.5 py-2.5 text-sm text-[var(--admin-warning-ink)]"
    >
      <strong>
        Paraşüt, kullanıcı adı ve şifreyle girişi {PASSWORD_GRANT_ENDS_LABEL}
        &apos;da kapatıyor ({left}).
      </strong>{" "}
      O günden sonra fatura kesilebilmesi için hesabın aşağıdan bir kez
      bağlanması gerekir: önce üç bilgiyi kaydet, sonra &quot;Paraşüt hesabını
      bağla&quot;. Bağlanana kadar faturalar eski yöntemle kesilmeye devam
      eder.
    </p>
  );
}

function BranchCard({ b, ready }: { b: BranchConnectionView; ready: boolean }) {
  const saved = Boolean(b.clientId && b.companyId && b.hasSecret);
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-[var(--admin-border)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--admin-text)]">
          {b.label}
          {b.home ? " (ana şube)" : ""}
        </h3>
        <StatusBadge b={b} />
      </div>

      <div className="flex flex-col gap-1 text-sm">
        <p className={b.using.ok ? undefined : "text-[var(--admin-danger-ink)]"}>
          {b.using.ok ? `Bu şubenin faturaları: ${b.usingLabel}` : b.usingLabel}
        </p>
        {b.connected ? (
          <p className="text-[var(--admin-text-soft)]">
            {b.connectedAt ? `Bağlandı: ${formatDateTime(b.connectedAt)}` : ""}
            {b.connectedBy ? ` (${b.connectedBy})` : ""}
            {b.refreshedAt
              ? ` · Son yenileme: ${formatDateTime(b.refreshedAt)}`
              : ""}
          </p>
        ) : null}
        {b.stale ? (
          <p role="alert" className="text-[var(--admin-warning-ink)]">
            Bağlantı 23 gündür yenilenmedi; 30. günde düşer. &quot;Bağlantıyı
            sına&quot;ya bas (yeniler); olmazsa yeniden bağla.
          </p>
        ) : null}
        {b.lastError ? (
          <p role="alert" className="text-[var(--admin-danger-ink)]">
            {b.lastErrorAt ? `${formatDateTime(b.lastErrorAt)}: ` : ""}
            {b.lastError}
          </p>
        ) : null}
        {b.secretUnreadable ? (
          <p role="alert" className="text-[var(--admin-danger-ink)]">
            Kayıtlı Client Secret okunamıyor (ADMIN_SESSION_SECRET değişmiş).
            Client Secret&apos;ı yeniden girip kaydet, sonra hesabı yeniden
            bağla.
          </p>
        ) : null}
        {b.sharesCompanyWith.length > 0 ? (
          <p className="text-[var(--admin-text-soft)]">
            {b.sharesCompanyWith.join(", ")} ile aynı firma numarası: ayrı
            bağlantıya gerek yok. Bu şubenin üç alanını boşaltıp kaydedersen ana
            şubenin bağlantısını kullanır.
          </p>
        ) : b.sharesClientWith.length > 0 ? (
          <p className="text-[var(--admin-text-soft)]">
            {b.sharesClientWith.join(", ")} ile aynı Client ID: iki şubeyi aynı
            Paraşüt kullanıcısıyla bağlama, birbirinin oturumunu düşürebilir.
          </p>
        ) : null}
      </div>

      <ActionForm
        action={saveParasutSettingsAction}
        className="flex flex-col gap-3"
      >
        <input type="hidden" name="branch" value={b.branch} />
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <Field label="Client ID">
              <TextInput
                name="clientId"
                defaultValue={b.clientId}
                autoComplete="off"
                spellCheck={false}
                maxLength={200}
              />
            </Field>
            <FormFieldError name="clientId" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Field
              label="Client Secret"
              hint={
                b.hasSecret
                  ? "Kayıtlı; ekranda gösterilmez. Değiştirmek için yenisini yaz."
                  : "Kaydedilince bir daha gösterilmez."
              }
            >
              <TextInput
                name="clientSecret"
                type="password"
                autoComplete="new-password"
                spellCheck={false}
                maxLength={500}
                placeholder={b.hasSecret ? "••••••••" : ""}
              />
            </Field>
            <FormFieldError name="clientSecret" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Field
              label="Firma numarası"
              hint="Paraşüt'e girince adres çubuğundaki sayı."
            >
              <TextInput
                name="companyId"
                defaultValue={b.companyId}
                inputMode="numeric"
                autoComplete="off"
                maxLength={12}
              />
            </Field>
            <FormFieldError name="companyId" />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton variant={saved ? "ghost" : "primary"}>Kaydet</SubmitButton>
          <FormMessage />
        </div>
      </ActionForm>

      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--admin-border)] pt-3">
        <ParasutConnectButton
          branch={b.branch}
          variant={saved && !b.connected ? "primary" : "ghost"}
          disabledReason={
            !ready
              ? "ADMIN_SESSION_SECRET eksik ya da kısa"
              : saved
                ? undefined
                : "Önce üç bilgiyi girip kaydet"
          }
        >
          {b.connected ? "Yeniden bağla" : "Paraşüt hesabını bağla"}
        </ParasutConnectButton>
        <ActionButton
          action={checkParasutConnectionAction}
          hidden={{ branch: b.branch }}
          pendingLabel="Sınanıyor…"
        >
          Bağlantıyı sına
        </ActionButton>
        {b.connected ? (
          <ConfirmButton
            action={disconnectParasutAction}
            hidden={{ branch: b.branch }}
            label="Bağlantıyı kes"
            title={`${b.label} şubesinin Paraşüt bağlantısı kesilsin mi?`}
            description="Kayıtlı oturum silinir; Client ID, Client Secret ve firma numarası kalır. Bu şubenin faturaları yeniden bağlanana kadar ana şubenin hesabından ya da eski yöntemle kesilir; ikisi de yoksa bekler."
            confirmLabel="Bağlantıyı kes"
          />
        ) : null}
      </div>
    </div>
  );
}

export function ParasutConnectionCard({ view }: { view: ConnectionsView }) {
  return (
    <Section
      id="parasut-baglantisi"
      title="Paraşüt bağlantısı"
      description="Her şube kendi Paraşüt hesabını bağlayabilir. Kendi hesabını bağlamayan şubenin faturaları ana şubenin hesabından kesilir."
    >
      <div className="flex flex-col gap-4">
        <DeadlineNote view={view} />
        {!view.ready ? (
          <p role="alert" className="text-sm text-[var(--admin-danger-ink)]">
            ADMIN_SESSION_SECRET en az 32 karakter olmalı: Client Secret ve
            oturum onunla şifrelenip saklanır. Vercel&apos;de düzeltilene kadar
            hesap bağlanamaz.
          </p>
        ) : null}
        {view.settingsProblem ? (
          <p role="alert" className="text-sm text-[var(--admin-danger-ink)]">
            {view.settingsProblem}
          </p>
        ) : null}

        <div className="flex flex-col gap-2 rounded-2xl bg-[var(--admin-panel)] p-4 text-sm">
          <p className="font-medium text-[var(--admin-text)]">
            DevHub&apos;a yazılacak dönüş adresi (Redirect URL)
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code
              className="min-w-0 rounded-lg bg-[var(--admin-surface)] px-3 py-2 text-[13px] break-all"
              style={CODE_STYLE}
            >
              {view.redirectUri}
            </code>
            <CopyValueButton value={view.redirectCopy} />
          </div>
          <p className="text-[var(--admin-text-soft)]">
            Paraşüt DevHub&apos;daki uygulamanın Redirect URL&apos;i bununla
            harfi harfine aynı olmalı; bütün şubeler için aynı adres. DevHub
            kutusunun başında https:// zaten yazar: Kopyala adresi onsuz
            kopyalar. Uygulama başka bir adresle açıldıysa (örneğin köşk
            panelinin adresiyle) site için ayrı bir uygulama aç.
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {view.branches.map((b) => (
            <BranchCard key={b.branch} b={b} ready={view.ready} />
          ))}
        </div>
      </div>
    </Section>
  );
}
