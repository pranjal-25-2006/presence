import VideoEditor from "@/components/VideoEditor";
import { requireUser } from "@/lib/server";

export default async function VideoPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  return <VideoEditor id={id} />;
}
