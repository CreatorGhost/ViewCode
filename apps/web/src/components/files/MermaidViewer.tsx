import { T } from "gt-react";
import { Suspense, useState } from "react";

import { MermaidDiagram } from "../chat/MermaidDiagram";

// ViewCode renders standalone diagrams with the chat's Mermaid renderer and theme.
const ignoreFailure = () => {};

export default function MermaidViewer(props: { readonly text: string }) {
  const [expanded, setExpanded] = useState(false);
  // Mermaid lays out DOM before sanitizing its SVG. Refuse resource and config
  // syntax before that pass so standalone files cannot initiate requests. Node
  // metadata is YAML, whose escaped/aliased image keys cannot be checked lexically.
  if (
    /%%\s*\{|^\s*---|<\/?[A-Za-z]|<[!?]|@\s*\{|\b(?:img|image)\s*:|url\s*\(|@import|(?:https?|data|blob|file):/im.test(
      props.text,
    )
  )
    return (
      <div role="alert" className="p-6 text-xs text-muted-foreground">
        <T>
          This diagram contains resource URLs, markup, node metadata, or custom configuration. Show
          Mermaid source to inspect it safely.
        </T>
      </div>
    );
  return (
    <div
      tabIndex={-1}
      aria-keyshortcuts="Space Shift+Space"
      className="scrollbar-gutter-both min-h-0 flex-1 overflow-auto p-6 outline-none [&_*]:animate-none!"
    >
      <Suspense fallback={null}>
        <MermaidDiagram
          source={props.text}
          fallback={<pre className="font-mono text-xs whitespace-pre-wrap">{props.text}</pre>}
          expanded={expanded}
          onExpandedChange={setExpanded}
          onFailedChange={ignoreFailure}
        />
      </Suspense>
    </div>
  );
}
