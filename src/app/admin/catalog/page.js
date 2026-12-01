import Link from "next/link";
import {
  CategoryForm,
  SkillForm,
  VerificationRequirementForm,
} from "@/components/admin/catalog-forms.js";
import { getAdminCatalogData } from "@/lib/ui/dashboard-data.js";

export const dynamic = "force-dynamic";

export default async function AdminCatalogPage() {
  const { categories } = await getAdminCatalogData();

  return (
    <section className="grid gap-8">
      <header className="grid gap-2">
        <p className="text-sm font-medium text-brand">Admin workspace</p>
        <h1 className="text-3xl font-semibold sm:text-4xl">Catalog management</h1>
        <p className="max-w-2xl text-ink-muted">
          Create categories, skills, and verification requirements using the existing admin
          endpoints.
        </p>
        <Link href="/admin" className="mt-2 font-medium text-brand">
          Back to overview
        </Link>
      </header>

      <div className="grid gap-6 lg:grid-cols-3">
        <CategoryForm />
        <SkillForm categories={categories} />
        <VerificationRequirementForm categories={categories} />
      </div>

      <section className="rounded-lg border border-border bg-surface p-6 shadow-sm">
        <h2 className="text-xl font-semibold">Current catalog</h2>
        {categories.length === 0 ? (
          <p className="mt-4 text-sm text-ink-muted">No active categories yet.</p>
        ) : (
          <ul className="mt-4 grid gap-4">
            {categories.map((category) => (
              <li key={category.id} className="rounded-md border border-border p-4">
                <h3 className="font-semibold">{category.name}</h3>
                <p className="text-sm text-ink-muted">/{category.slug}</p>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <div>
                    <h4 className="text-sm font-medium">Skills</h4>
                    {category.skills.length === 0 ? (
                      <p className="mt-1 text-sm text-ink-muted">No active skills.</p>
                    ) : (
                      <ul className="mt-1 grid gap-1 text-sm">
                        {category.skills.map((skill) => (
                          <li key={skill.id}>{skill.name}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <h4 className="text-sm font-medium">Verification requirements</h4>
                    {category.requirements.length === 0 ? (
                      <p className="mt-1 text-sm text-ink-muted">
                        No active requirements.
                      </p>
                    ) : (
                      <ul className="mt-1 grid gap-1 text-sm">
                        {category.requirements.map((requirement) => (
                          <li key={requirement.id}>
                            {requirement.name}
                            <span className="text-ink-muted">
                              {requirement.isRequired ? " (required)" : " (optional)"}
                              {requirement.validityMonths
                                ? `, valid ${requirement.validityMonths} months`
                                : ""}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
