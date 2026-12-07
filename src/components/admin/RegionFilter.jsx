"use client";
import { useState } from "react";
export default function RegionFilter({ provinces, districts, initial, showDistrict = true }) {
  const [province, set] = useState(initial.provinceId || "");
  return (
    <>
      <label>
        Province
        <select name="provinceId" value={province} onChange={(e) => set(e.target.value)}>
          <option value="">All provinces</option>
          {provinces.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </label>
      {showDistrict && (
        <label>
          District
          <select
            name="districtId"
            key={province}
            defaultValue={
              String(initial.provinceId || "") === province ? initial.districtId || "" : ""
            }
          >
            <option value="">All districts</option>
            {districts
              .filter((d) => !province || d.provinceId === Number(province))
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </select>
        </label>
      )}
    </>
  );
}
