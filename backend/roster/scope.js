// Roster ka data role ke hisaab se chhota karna. Sirf hisaab-kitaab, database ka kaam nahi.
// manager: sab. pod lead: apna pod. employee: sirf khud. brand viewer: sirf apna brand.

// Kis status ke roster kaun dekh sakta hai
function visibleStatuses(role) {
  if (role === "manager") return ["draft", "in_review", "approved", "published"];
  if (role === "pod_lead") return ["in_review", "approved", "published"];
  return ["published"];
}

function scopeRosterPayload(user, p) {
  if (user.role === "manager") {
    return { ...p, names: Object.fromEntries(p.employees.map((e) => [e.id, e.name])) };
  }

  let employees;
  let entries;
  let processIds;
  let allocations;
  let assignments;

  if (user.role === "brand_viewer") {
    processIds = new Set(p.processes.filter((x) => x.brand_id === user.brand_id).map((x) => x.id));
    allocations = p.allocations.filter((a) => processIds.has(a.process_id));
    const cover = new Set(allocations.map((a) => a.employee_id));
    return {
      ...p,
      employees: [], // brand ko roster ki rows nahi dikhti, sirf coverage
      entries: [],
      assignments: [],
      gaps: [],
      allocations,
      processes: p.processes.filter((x) => processIds.has(x.id)),
      demand: p.demand.filter((d) => processIds.has(d[0])),
      names: Object.fromEntries(p.employees.filter((e) => cover.has(e.id)).map((e) => [e.id, e.name])),
    };
  }

  if (user.role === "pod_lead") {
    employees = p.employees.filter((e) => e.pod_id === user.pod_id);
    const ids = new Set(employees.map((e) => e.id));
    assignments = p.assignments.filter((a) => ids.has(a.employee_id));
    processIds = new Set(assignments.map((a) => a.process_id));
    // pod ke processes par kaun cover kar raha hai (naam ke saath), kisi bhi pod se
    allocations = p.allocations.filter((a) => ids.has(a.employee_id) || processIds.has(a.process_id));
    entries = p.entries.filter((e) => ids.has(e.employee_id));
    const covering = new Set(allocations.filter((a) => processIds.has(a.process_id)).map((a) => a.employee_id));
    return {
      ...p,
      employees,
      entries,
      assignments,
      gaps: [],
      allocations: allocations.filter((a) => ids.has(a.employee_id) || processIds.has(a.process_id)),
      processes: p.processes.filter((x) => processIds.has(x.id)),
      demand: p.demand.filter((d) => processIds.has(d[0])),
      names: Object.fromEntries(p.employees.filter((e) => ids.has(e.id) || covering.has(e.id)).map((e) => [e.id, e.name])),
    };
  }

  // employee: sirf khud ka
  employees = p.employees.filter((e) => e.id === user.employee_id);
  assignments = p.assignments.filter((a) => a.employee_id === user.employee_id);
  allocations = p.allocations.filter((a) => a.employee_id === user.employee_id);
  processIds = new Set([...assignments.map((a) => a.process_id), ...allocations.map((a) => a.process_id)]);
  return {
    ...p,
    employees,
    entries: p.entries.filter((e) => e.employee_id === user.employee_id),
    assignments,
    allocations,
    gaps: [],
    processes: p.processes.filter((x) => processIds.has(x.id)),
    demand: p.demand.filter((d) => processIds.has(d[0])),
    names: Object.fromEntries(employees.map((e) => [e.id, e.name])),
  };
}

module.exports = { visibleStatuses, scopeRosterPayload };
