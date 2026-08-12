// gray-matter 无官方类型声明（@types/gray-matter 已从 DefinitelyTyped 移除），此处提供最小声明
declare module "gray-matter" {
  interface MatterOptions {
    excerpt?: boolean;
  }
  interface MatterResult {
    data: Record<string, unknown>;
    content: string;
    excerpt?: string;
    isEmpty: boolean;
  }
  export default function matter(
    input: string | Buffer,
    options?: MatterOptions
  ): MatterResult;
}
