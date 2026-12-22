import LogoutButton from "@/components/LogoutButton";
import { requireBusinessPageContext } from "@/lib/page-auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export default async function AuditPage() {
  const context = await requireBusinessPageContext("dashboard.view");
  const [business, logs] = await Promise.all([
    prisma.business.findUnique({
      where: { id: context.businessId },
      select: { name: true },
    }),
    prisma.auditLog.findMany({
      where: { businessId: context.businessId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 100,
      select: {
        id: true,
        actorId: true,
        action: true,
        targetType: true,
        targetId: true,
        createdAt: true,
      },
    }),
  ]);

  const actorIds = [
    ...new Set(logs.map((log) => log.actorId).filter((id): id is string => id !== null)),
  ];
  const actors =
    actorIds.length > 0
      ? await prisma.user.findMany({
          where: { businessId: context.businessId, id: { in: actorIds } },
          select: { id: true, email: true, fullName: true },
        })
      : [];
  const actorMap = new Map(actors.map((actor) => [actor.id, actor]));

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <a className="brand" href="/dashboard">
          <span className="brand-mark" aria-hidden="true">F</span>
          <span>FonLock</span>
        </a>
        <div className="dashboard-user">
          <span>{business?.name ?? "Business"}</span>
          <LogoutButton />
        </div>
      </header>
      <section className="dashboard-content">
        <p className="eyebrow">SECURITY &amp; COMPLIANCE</p>
        <h1 className="dashboard-title">Audit logs</h1>
        <p className="dashboard-subtitle">
          Latest 100 recorded actions for this business, in Nairobi time.
        </p>
        <section className="records-panel" aria-labelledby="business-audit-title">
          <h2 id="business-audit-title">Activity history</h2>
          {logs.length === 0 ? (
            <p className="empty-state">No audit events have been recorded yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Action</th>
                    <th>Actor</th>
                    <th>Target</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((event) => {
                    const actor = event.actorId ? actorMap.get(event.actorId) : null;
                    return (
                      <tr key={event.id}>
                        <td>
                          {event.createdAt.toLocaleString("en-KE", {
                            timeZone: "Africa/Nairobi",
                          })}
                        </td>
                        <td>{event.action}</td>
                        <td>
                          {actor ? (
                            <>
                              {actor.fullName ?? actor.email}
                              {actor.fullName ? <small>{actor.email}</small> : null}
                            </>
                          ) : event.actorId ? (
                            event.actorId
                          ) : (
                            "System / Customer"
                          )}
                        </td>
                        <td>
                          {event.targetType}
                          {event.targetId ? <small>{event.targetId}</small> : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </section>
    </main>
  );
}
