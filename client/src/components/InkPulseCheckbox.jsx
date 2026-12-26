/*
From Uiverse.io by ali_7213 - https://uiverse.io/ali_7213/evil-zebra-79
MIT License, Copyright (c) ali_7213 (Ali)
*/

import React from "react";
import "./InkPulseCheckbox.css";

export default function InkPulseCheckbox({
  checked = false,
  onChange,
  disabled = false,
  size = 32,
  ariaLabel,
  className = "",
}) {
  return (
    <span
      className={`ink-pulse-cb${className ? ` ${className}` : ""}`}
      data-disabled={disabled ? "" : undefined}
      style={{ "--ipc-size": `${size}px` }}
    >
      <input
        type="checkbox"
        className="ink-pulse-cb__input"
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        aria-label={ariaLabel}
      />
      <span className="ink-pulse-cb__stage" aria-hidden="true">
        <span className="ink-pulse-cb__box">
          <span className="ink-pulse-cb__ink" />
          <span className="ink-pulse-cb__ripple" />

          <span className="ink-pulse-cb__drop ink-pulse-cb__drop--one" />
          <span className="ink-pulse-cb__drop ink-pulse-cb__drop--two" />
          <span className="ink-pulse-cb__drop ink-pulse-cb__drop--three" />
          <span className="ink-pulse-cb__drop ink-pulse-cb__drop--four" />
          <span className="ink-pulse-cb__drop ink-pulse-cb__drop--five" />
          <span className="ink-pulse-cb__drop ink-pulse-cb__drop--six" />

          <span className="ink-pulse-cb__check" />
        </span>
      </span>
    </span>
  );
}
