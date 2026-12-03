import VideoEditor from "@/components/VideoEditor";
import { requireUser } from "@/lib/server";

export default async function VideoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ clip?: string }> }) {
  await requireUser();
  const { id } = await params;
  const clip = Number((await searchParams).clip) || undefined;
  return <VideoEditor id={id} clip={clip} />;
}
