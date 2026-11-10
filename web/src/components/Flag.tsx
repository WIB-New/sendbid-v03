// Drapeau pays via flagcdn — les emojis drapeaux ne s'affichent pas sur
// Windows (ils rendent « CM » au lieu de 🇨🇲). Les images garantissent un
// rendu identique sur toutes les plateformes. Autorisé par la CSP (img-src https:).
export default function Flag({ code, size = 20 }: { code: string; size?: number }) {
  const w = size * 2 <= 40 ? 40 : size * 2 <= 80 ? 80 : 160;
  return (
    <img
      src={`https://flagcdn.com/w${w}/${code.toLowerCase()}.png`}
      srcSet={`https://flagcdn.com/w${w * 2}/${code.toLowerCase()}.png 2x`}
      width={size}
      height={Math.round(size * 0.72)}
      alt={code}
      loading="lazy"
      style={{ borderRadius: 3, objectFit: "cover", display: "block", flexShrink: 0 }}
    />
  );
}
