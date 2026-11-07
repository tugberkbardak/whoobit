export function Svg({ html }: { html: string }) {
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
