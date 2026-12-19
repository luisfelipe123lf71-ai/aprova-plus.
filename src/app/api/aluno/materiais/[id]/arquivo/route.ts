import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const BUCKET = "aprova-materiais";
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();

  if (authError || !authData?.claims?.sub) {
    return new NextResponse("Autenticação necessária.", { status: 401 });
  }

  const { id } = await params;
  if (!uuidPattern.test(id)) {
    return new NextResponse("Material não encontrado.", { status: 404 });
  }

  const { data: material, error } = await supabase
    .from("materials")
    .select("storage_path")
    .eq("id", id)
    .eq("is_published", true)
    .maybeSingle();

  if (error || !material?.storage_path) {
    return new NextResponse("Arquivo não encontrado ou indisponível.", {
      status: 404,
    });
  }

  const { data, error: signedUrlError } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(material.storage_path, 5 * 60);

  if (signedUrlError || !data?.signedUrl) {
    return new NextResponse("Não foi possível abrir este arquivo.", {
      status: 404,
    });
  }

  return NextResponse.redirect(data.signedUrl, {
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
    },
  });
}
