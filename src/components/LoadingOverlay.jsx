import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faSpinner } from '@fortawesome/free-solid-svg-icons';

const LoadingOverlay = ({ loading }) => {
  if (!loading) return null;

  return (
    <div className="absolute inset-0 z-50 flex cursor-not-allowed items-center justify-center backdrop-blur-sm"
      style={{ background: 'var(--panel)' }}>
      <FontAwesomeIcon icon={faSpinner} className="t-accent animate-spin text-3xl" />
    </div>
  );
};

export default LoadingOverlay;
