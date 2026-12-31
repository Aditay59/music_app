import { IconContext } from 'react-icons';
import {
  IoMdSkipBackward,
  IoMdSkipForward,
  IoMdPlay,
  IoMdPause,
  IoMdShuffle,
  IoMdRepeat,
} from 'react-icons/io';
import { MdRepeatOne } from 'react-icons/md';
import '../styles/controls.css';

const Controls = ({
  isPlaying,
  isLoading = false,
  togglePlay,
  handleNext,
  handlePrev,
  isShuffle,
  toggleShuffle,
  repeatMode,
  repeatRemaining = 0,
  cycleRepeat,
  bumpRepeatSong,
  compact = false,
}) => {
  const shuffleTip = isShuffle ? 'Shuffle: On' : 'Shuffle: Off';
  const repeatAllTip = repeatMode === 'all' ? 'Repeat Queue: On' : 'Repeat Queue: Off';

  let repeatSongTip = 'Repeat Song (click to set count)';
  let repeatSongBadge = null;
  if (repeatMode === 'count' && repeatRemaining > 0) {
    repeatSongTip =
      repeatRemaining < 3
        ? `Repeat Song: ${repeatRemaining}× left (click for ${repeatRemaining + 1}×)`
        : `Repeat Song: ${repeatRemaining}× left (click for ∞)`;
    repeatSongBadge = `${repeatRemaining}`;
  } else if (repeatMode === 'one') {
    repeatSongTip = 'Repeat Song: ∞ (click to turn off)';
    repeatSongBadge = '∞';
  }

  return (
    <IconContext.Provider value={{ color: '#e2e8f0' }}>
      <div className="controls-wrapper">
        <div className="controls-primary">
          <button
            type="button"
            className="action-btn tip-btn"
            onClick={handlePrev}
            data-tooltip="Previous"
            aria-label="Previous"
          >
            <IoMdSkipBackward size={23} />
          </button>

          {!compact && (
            <button
              type="button"
              className={`play-pause-btn tip-btn ${isPlaying ? 'active' : ''} ${isLoading ? 'loading' : ''}`}
              onClick={togglePlay}
              data-tooltip={isLoading ? 'Loading…' : isPlaying ? 'Pause (Space)' : 'Play (Space)'}
              aria-label={isLoading ? 'Loading' : isPlaying ? 'Pause' : 'Play'}
            >
              {isLoading ? (
                <span className="btn-loader-ring" />
              ) : isPlaying ? (
                <IoMdPause size={24} color="#090b10" />
              ) : (
                <IoMdPlay size={24} color="#090b10" style={{ marginLeft: 3 }} />
              )}
            </button>
          )}

          <button
            type="button"
            className="action-btn tip-btn"
            onClick={() => handleNext(false)}
            data-tooltip="Next"
            aria-label="Next"
          >
            <IoMdSkipForward size={23} />
          </button>
        </div>

        <div className="controls-secondary">
          <button
            type="button"
            className={`action-btn small tip-btn ${isShuffle ? 'active-toggle' : ''}`}
            onClick={toggleShuffle}
            data-tooltip={shuffleTip}
            aria-label={shuffleTip}
          >
            <IoMdShuffle size={19} />
          </button>

          <button
            type="button"
            className={`action-btn small tip-btn ${repeatMode === 'all' ? 'active-toggle' : ''}`}
            onClick={cycleRepeat}
            data-tooltip={repeatAllTip}
            aria-label={repeatAllTip}
          >
            <IoMdRepeat size={19} />
          </button>

          <button
            type="button"
            className={`action-btn small tip-btn ${
              repeatMode === 'count' || repeatMode === 'one' ? 'active-toggle' : ''
            }`}
            onClick={bumpRepeatSong}
            data-tooltip={repeatSongTip}
            aria-label={repeatSongTip}
          >
            <MdRepeatOne size={20} />
            {repeatSongBadge && <span className="repeat-one-dot">{repeatSongBadge}</span>}
          </button>
        </div>
      </div>
    </IconContext.Provider>
  );
};

export default Controls;
