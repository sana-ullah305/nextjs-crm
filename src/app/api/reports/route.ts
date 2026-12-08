import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { apiHandler, ok } from "@/server/api";
import { requireApiUserWith } from "@/server/rbac";
import { db } from "@/server/db";
import { format } from "date-fns";
import * as XLSX from "xlsx";

const reportQuerySchema = z.object({
  period: z.enum(["month", "quarter", "year"]).default("month"),
  format: z.enum(["json", "csv", "xlsx"]).default("json"),
  salesperson: z.string().optional(),
  team: z.string().optional(),
  leadSource: z.string().optional(),
  stage: z.string().optional(),
  opportunityStatus: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
});

type ReportRow = Record<string, string | number>;

function csvEscape(v: string | number): string {
  const cell = String(v ?? "");
  const quoted = /[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
  return /^[=+\-@]/.test(quoted) ? `'${quoted}` : quoted;
}

function toCsv(rows: ReportRow[], columns: Array<{ key: string; header: string }>): string {
  const header = columns.map((c) => c.header).join(",");
  const body = rows.map((r) => columns.map((c) => csvEscape(r[c.key] ?? "")).join(",")).join("\n");
  return [header, body].join("\n");
}

function periodStart(period: string): Date {
  const now = new Date();
  if (period === "year") return new Date(now.getFullYear() - 1, now.getMonth(), 1);
  if (period === "quarter") return new Date(now.getFullYear(), now.getMonth() - 3, 1);
  return new Date(now.getFullYear(), now.getMonth() - 1, 1);
}

export const GET = apiHandler(async (req) => {
  const user = await requireApiUserWith("reports:read");
  const params = Object.fromEntries(new URL(req.url).searchParams.entries());
  const q = reportQuerySchema.parse(params);
  const orgId = user.organizationId;
  const start = periodStart(q.period);

  const [wonDeals, lostDeals, leads, contacts, users, openDealsRaw, sources] = await Promise.all([
    db.deal.findMany({
      where: { organizationId: orgId, deletedAt: null, status: "WON", wonAt: { gte: start } },
      select: { id: true, value: true, wonAt: true, ownerId: true, sourceId: true },
    }),
    db.deal.findMany({
      where: { organizationId: orgId, deletedAt: null, status: "LOST", lostAt: { gte: start } },
      select: { id: true, value: true, lostReason: true, lostAt: true },
    }),
    db.lead.findMany({
      where: { organizationId: orgId, deletedAt: null },
      select: { id: true, status: true, sourceId: true, createdAt: true, convertedAt: true },
    }),
    db.contact.findMany({
      where: { organizationId: orgId, deletedAt: null, createdAt: { gte: start } },
      select: { id: true, createdAt: true },
    }),
    db.user.findMany({
      where: { organizationId: orgId, isActive: true },
      select: {
        id: true,
        name: true,
        avatarColor: true,
        teamMemberships: { select: { teamId: true } },
        ownedDeals: { where: { deletedAt: null }, select: { id: true, status: true, value: true, stageId: true, sourceId: true, ownerId: true } },
        assignedLeads: { where: { deletedAt: null }, select: { id: true, status: true, sourceId: true } },
      },
    }),
    db.deal.findMany({
      where: { organizationId: orgId, deletedAt: null, status: "OPEN" },
      include: { stage: { select: { id: true, name: true, probability: true } } },
    }),
    db.leadSource.findMany({
      where: { organizationId: orgId },
      select: { id: true, name: true },
    }),
  ]);

  const now = new Date();
  const fromDate = q.from ? new Date(q.from) : null;
  const toDate = q.to ? new Date(q.to) : null;
  const dateOk = (d: Date | null | undefined) => {
    if (!d) return true;
    if (fromDate && d < fromDate) return false;
    if (toDate && d > toDate) return false;
    return true;
  };
  const teamFilter = q.team;
  const filteredUsers = teamFilter
    ? users.filter((u) => (u.teamMemberships ?? []).some((t) => t.teamId === teamFilter))
    : users;
  const usersFiltered = filteredUsers.map((u) => ({
    ...u,
    ownedDeals: (u.ownedDeals ?? []).filter((d) => {
      if (q.salesperson && d.ownerId !== q.salesperson) return false;
      if (q.leadSource && d.sourceId !== q.leadSource) return false;
      if (q.stage && d.stageId !== q.stage) return false;
      if (q.opportunityStatus && d.status !== q.opportunityStatus) return false;
      return true;
    }),
  }));
  const wonFiltered = wonDeals.filter((d) => {
    if (q.salesperson && d.ownerId !== q.salesperson) return false;
    if (q.leadSource && d.sourceId !== q.leadSource) return false;
    if (!dateOk(d.wonAt)) return false;
    return true;
  });
  const lostFiltered = lostDeals.filter((d) => dateOk(d.lostAt));
  const leadsFiltered = leads.filter((l) => {
    if (q.leadSource && l.sourceId !== q.leadSource) return false;
    if (!dateOk(l.createdAt)) return false;
    return true;
  });
  const openFiltered = (openDealsRaw ?? []).filter((d) => {
    if (q.salesperson && d.ownerId !== q.salesperson) return false;
    if (q.leadSource && d.sourceId !== q.leadSource) return false;
    if (q.stage && d.stageId !== q.stage) return false;
    if (q.opportunityStatus && q.opportunityStatus !== "OPEN") return false;
    return true;
  });

  const wonDealsF = wonFiltered;
  const lostDealsF = lostFiltered;
  const leadsF = leadsFiltered;
  const usersF = usersFiltered;
  const openDeals = openFiltered;

  // alias
  (wonDeals as unknown as typeof wonDealsF) = wonDealsF;
  (lostDeals as unknown as typeof lostDealsF) = lostDealsF;
  (leads as unknown as typeof leadsF) = leadsF;
  (users as unknown as typeof usersF) = usersF;

  const spanMonths = q.period === "year" ? 13 : q.period === "quarter" ? 4 : 2;
  const months: { month: string; revenue: number; dealsWon: number }[] = [];
  for (let i = spanMonths - 1; i >= 0; i--) {
    const s = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const e = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
    const won = wonDeals.filter((d) => d.wonAt && d.wonAt >= s && d.wonAt < e);
    months.push({
      month: s.toLocaleString("en-US", { month: "short", year: "2-digit" }),
      revenue: won.reduce((sum, d) => sum + d.value, 0),
      dealsWon: won.length,
    });
  }

  const teamPerformance = users.map((u) => {
    const owned = u.ownedDeals;
    const won = owned.filter((d) => d.status === "WON");
    const lost = owned.filter((d) => d.status === "LOST");
    const open = owned.filter((d) => d.status === "OPEN");
    return {
      userId: u.id,
      name: u.name,
      avatarColor: u.avatarColor,
      wonCount: won.length,
      wonValue: won.reduce((s, d) => s + d.value, 0),
      lostCount: lost.length,
      openCount: open.length,
      openValue: open.reduce((s, d) => s + d.value, 0),
      winRate:
        won.length + lost.length > 0 ? Math.round((won.length / (won.length + lost.length)) * 100) : 0,
      leadsAssigned: u.assignedLeads.length,
      leadsConverted: u.assignedLeads.filter((l) => l.status === "CONVERTED").length,
    };
  });

  const funnel = ["NEW", "CONTACTED", "QUALIFIED", "CONVERTED"].map((status) => ({
    status,
    count: leads.filter((l) => l.status === status).length,
  }));

  // openDeals already computed above


  // Forecasting: expected revenue by stage (probability-weighted)
  const stageForecast = new Map<string, { name: string; probability: number; weightedValue: number; count: number }>();
  for (const d of openDeals) {
    const key = d.stage.id;
    const prob = d.stage.probability / 100;
    const weighted = d.value * prob;
    if (stageForecast.has(key)) {
      const cur = stageForecast.get(key)!;
      cur.weightedValue += weighted;
      cur.count += 1;
    } else {
      stageForecast.set(key, { name: d.stage.name, probability: d.stage.probability, weightedValue: weighted, count: 1 });
    }
  }
  const forecastByStage = Array.from(stageForecast.values()).map((s) => ({
    stage: s.name,
    probability: s.probability,
    weightedValue: Math.round(s.weightedValue * 100) / 100,
    count: s.count,
  })).sort((a, b) => b.weightedValue - a.weightedValue);

  // Monthly trend: expected close dates of open deals
  const monthlyForecast = new Map<string, { month: string; expectedRevenue: number; weightedRevenue: number; count: number }>();
  const forecastMonths = q.period === "year" ? 12 : q.period === "quarter" ? 6 : 3;
  for (let i = 0; i < forecastMonths; i++) {
    const s = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const key = format(s, "yyyy-MM");
    monthlyForecast.set(key, { month: format(s, "MMM yyyy"), expectedRevenue: 0, weightedRevenue: 0, count: 0 });
  }
  for (const d of openDeals) {
    if (d.expectedCloseDate) {
      const key = format(d.expectedCloseDate, "yyyy-MM");
      if (monthlyForecast.has(key)) {
        const cur = monthlyForecast.get(key)!;
        cur.expectedRevenue += d.value;
        cur.weightedRevenue += d.value * (d.stage.probability / 100);
        cur.count += 1;
      }
    }
  }
  const monthlyTrend = Array.from(monthlyForecast.values()).map((m) => ({
    month: m.month,
    expectedRevenue: Math.round(m.expectedRevenue * 100) / 100,
    weightedRevenue: Math.round(m.weightedRevenue * 100) / 100,
    count: m.count,
  }));

  const sourceMap = new Map(sources.map((s) => [s.id, s.name]));
  const acquisitionBySource = sources
    .map((s) => {
      const rows = leads.filter((l) => l.sourceId === s.id);
      return {
        source: s.name,
        leads: rows.length,
        converted: rows.filter((l) => l.status === "CONVERTED").length,
      };
    })
    .filter((s) => s.leads > 0 || sourceMap.size === 0)
    .sort((a, b) => b.leads - a.leads);
  void sourceMap;

  const totalLeads = leads.length;
  const convertedLeads = leads.filter((l) => l.status === "CONVERTED").length;

  const summary = {
    revenue: wonDeals.reduce((s, d) => s + d.value, 0),
    dealsWon: wonDeals.length,
    dealsLost: lostDeals.length,
    winRate:
      wonDeals.length + lostDeals.length > 0
        ? Math.round((wonDeals.length / (wonDeals.length + lostDeals.length)) * 100)
        : 0,
    totalLeads,
    convertedLeads,
    leadConversionRate: totalLeads > 0 ? Math.round((convertedLeads / totalLeads) * 100) : 0,
    newContacts: contacts.length,
  };

  if (q.format === "xlsx") {
    const rows: ReportRow[] = [];
    rows.push({ section: "SUMMARY", metric: "Revenue", value: summary.revenue });
    rows.push({ section: "SUMMARY", metric: "Deals Won", value: summary.dealsWon });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Report");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    return new NextResponse(buf, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="report-${q.period}-${Date.now()}.xlsx"`,
      },
    });
  }

  if (q.format === "csv") {
    const rows: ReportRow[] = [];
    rows.push({ section: "SUMMARY", metric: "Revenue", value: summary.revenue });
    rows.push({ section: "SUMMARY", metric: "Deals Won", value: summary.dealsWon });
    rows.push({ section: "SUMMARY", metric: "Win Rate %", value: summary.winRate });
    rows.push({ section: "SUMMARY", metric: "Total Leads", value: summary.totalLeads });
    rows.push({ section: "SUMMARY", metric: "Lead Conversion %", value: summary.leadConversionRate });
    for (const m of months) rows.push({ section: "MONTHLY", metric: m.month, value: m.revenue });
    for (const t of teamPerformance) rows.push({ section: "TEAM", metric: t.name, value: t.wonValue });
    for (const s of acquisitionBySource) rows.push({ section: "SOURCE", metric: s.source, value: s.leads });
    const csv = toCsv(rows, [
      { key: "section", header: "Section" },
      { key: "metric", header: "Metric" },
      { key: "value", header: "Value" },
    ]);
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="report-${q.period}-${Date.now()}.csv"`,
      },
    });
  }

  const forecastSummary = {
    totalExpectedRevenue: openDeals.reduce((s: number, d) => s + d.value, 0),
    probabilityWeightedForecast: openDeals.reduce((s: number, d) => s + d.value * (d.stage.probability / 100), 0),
    dealsClosingThisMonth: openDeals.filter((d) => d.expectedCloseDate && d.expectedCloseDate.getMonth() === now.getMonth() && d.expectedCloseDate.getFullYear() === now.getFullYear()).length,
    dealsClosingThisQuarter: openDeals.filter((d) => d.expectedCloseDate && d.expectedCloseDate >= new Date(now.getFullYear(), now.getMonth(), 1) && d.expectedCloseDate <= new Date(now.getFullYear(), now.getMonth() + 3, 0)).length,
    pipelineCoverageRatio: summary.revenue > 0 ? Math.round((openDeals.reduce((s: number, d) => s + d.value, 0) / summary.revenue) * 100) / 100 : 0,
  };

  return ok({ summary, months, teamPerformance, funnel, acquisitionBySource, forecastByStage, monthlyTrend, forecastSummary });
});
