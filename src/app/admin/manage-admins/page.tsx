import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/shared/app-shell";
import { Dashboard } from "@/components/shared/dashboard";
import { auth } from "@/lib/auth";
import { getAdminManagementData } from "@/services/admin-management-service";
import { AdminRoleButton } from "./_components/admin-role-button";

export default async function ManageAdminsPage({ searchParams }: { searchParams: Promise<{ email?: string | string[] }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) redirect("/login");
  const params = await searchParams;
  const email = typeof params.email === "string" ? params.email.trim().slice(0, 255) : "";
  const data = await getAdminManagementData(session.user.id, email);
  if (!data) notFound();

  function row(account: NonNullable<Awaited<ReturnType<typeof getAdminManagementData>>>["admins"][number]) {
    return (
      <li key={account.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dedede] p-3 dark:border-[#38383c]">
        <div className="min-w-0 flex-1">
          <p className="break-words font-bold">{account.name}</p>
          <p className="break-all text-xs text-[#666] dark:text-[#a1a1aa]">{account.email} · {account.role === "ADMIN" ? "Admin" : "User"}</p>
          {!account.emailVerified ? <p className="text-xs">Email not verified</p> : null}
        </div>
        {account.role === "USER" && !account.emailVerified && !account.protected
          ? <span className="text-xs">Email verification required</span>
          : <AdminRoleButton key={`${account.id}-${account.role}`} account={account} />}
      </li>
    );
  }

  return (
    <AppShell>
      <Dashboard title="Manage admins" description="Only the verified owner can grant or remove admin access. Administrators can review and publish submitted charts.">
        <form method="get" className="grid gap-2 sm:flex">
          <label className="min-w-0 flex-1">
            <span className="block text-sm font-bold">Find an account by exact email</span>
            <input type="email" required name="email" defaultValue={email} maxLength={255} autoComplete="off" className="mt-1 h-11 w-full min-w-0 rounded-xl border border-[#dedede] bg-transparent px-3 text-[16px] dark:border-[#38383c]" />
          </label>
          <button className="self-end rounded-full bg-[#ed1746] px-5 py-3 text-sm font-bold text-white">Find account</button>
        </form>
        {email ? <section className="mt-5">
          <h2 className="font-bold">Search result</h2>
          {data.target ? <ul className="mt-2">{row(data.target)}</ul> : <p className="mt-2 text-sm text-[#666] dark:text-[#a1a1aa]">No exact email match.</p>}
        </section> : null}
        <section className="mt-7">
          <h2 className="font-bold">Current admins ({data.admins.length})</h2>
          {data.admins.length ? <ul className="mt-2 grid gap-2">{data.admins.map(row)}</ul> : <p className="mt-2 text-sm text-[#666] dark:text-[#a1a1aa]">No admin accounts.</p>}
        </section>
      </Dashboard>
    </AppShell>
  );
}
