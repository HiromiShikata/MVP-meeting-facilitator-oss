import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import "./terms-document.css";

export type TermsDocumentBodyProps = { markdownBody: string };

const ALLOWED_URL = /^(https?:|mailto:)/i;

const toAllowedUrl = (url: string) => (ALLOWED_URL.test(url) ? url : "");

const components: Components = {
	h1: ({ children }) => <h3>{children}</h3>,
	h2: ({ children }) => <h3>{children}</h3>,
	h3: ({ children }) => <h4>{children}</h4>,
	h4: ({ children }) => <h5>{children}</h5>,
	h5: ({ children }) => <h5>{children}</h5>,
	h6: ({ children }) => <h5>{children}</h5>,
	a: ({ href, children }) => (href ? <a href={href}>{children}</a> : children),
	img: () => null,
	table: ({ children }) => (
		<div className="terms-table-scroll">
			<table>{children}</table>
		</div>
	),
};

export default function TermsDocumentBody({
	markdownBody,
}: TermsDocumentBodyProps) {
	return (
		<div className="terms-document-body">
			<Markdown
				remarkPlugins={[remarkGfm]}
				components={components}
				urlTransform={toAllowedUrl}
			>
				{markdownBody}
			</Markdown>
		</div>
	);
}
