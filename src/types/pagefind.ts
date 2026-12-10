export interface SearchResult {
  url: string;
  excerpt: string;
  meta: { title?: string; [key: string]: string | undefined };
}
export interface Pagefind {
  search(query: string): Promise<{ results: Array<{ data(): Promise<SearchResult> }> }>;
}
