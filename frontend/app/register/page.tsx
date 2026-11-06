import { Suspense } from "react";
import { RegisterForm } from "@/components/register-form";

export default function RegisterPage() {
  return (
    <main className="flex-1 flex items-center justify-center px-6 py-16">
      <Suspense>
        <RegisterForm />
      </Suspense>
    </main>
  );
}
