import Crest from './Crest.jsx';

export default function InstitutionLogo({ logo, size = 56, className = '' }) {
  if (logo) {
    return (
      <img
        src={logo}
        alt="Logo de la institución"
        className={className}
        style={{ height: size, maxWidth: size * 2.4, objectFit: 'contain' }}
      />
    );
  }
  return <Crest size={size} className={className} />;
}
