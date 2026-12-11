import React, { useCallback, useEffect, useRef, useState } from "react";
import { FaCrosshairs, FaMinus, FaPlus } from "react-icons/fa";
import useLocale from "../hooks/useLocale";
import { googleMapsLoader } from "../utils/googleMapsLoader";
import { getDefaultLocation } from "../constant/DEFAULT_LOCATIONS";

const HEBREW_MAP_ARIA_REPLACEMENTS = {
  "Map": "מפה",
  "Zoom in": "התקרבות",
  "Zoom out": "התרחקות",
  "Keyboard shortcuts": "קיצורי מקלדת",
  "Move left": "הזזה שמאלה",
  "Move right": "הזזה ימינה",
  "Move up": "הזזה למעלה",
  "Move down": "הזזה למטה",
  "Drag to pan": "גרירה להזזת המפה",
  "Open this area in Google Maps (opens a new window)": "פתיחת האזור במפות Google (נפתח בחלון חדש)",
};

export default function MapComponent({
  defaultLocation,
  address = "",
  onLocationSelect = () => { },
  mode = "interactive",
}) {
  const { t, language } = useLocale("shared");
  const resolvedDefaultLocation = defaultLocation || getDefaultLocation(language);
  const mapRef = useRef(null);
  const inputRef = useRef(null);
  const [currentAddress, setCurrentAddress] = useState(address);

  const mapInstance = useRef(null);
  const markerInstance = useRef(null);
  const geocoderInstance = useRef(null);

  const localizeMapControlsDom = useCallback(() => {
    const container = mapRef.current;
    if (!container || language !== "he") return;

    container.querySelectorAll("[aria-label], [title]").forEach((el) => {
      const aria = el.getAttribute("aria-label");
      if (aria && HEBREW_MAP_ARIA_REPLACEMENTS[aria]) {
        el.setAttribute("aria-label", HEBREW_MAP_ARIA_REPLACEMENTS[aria]);
      }
      const title = el.getAttribute("title");
      if (title && HEBREW_MAP_ARIA_REPLACEMENTS[title]) {
        el.setAttribute("title", HEBREW_MAP_ARIA_REPLACEMENTS[title]);
      }
    });
  }, [language]);

  const localizeRef = useRef(localizeMapControlsDom);
  useEffect(() => {
    localizeRef.current = localizeMapControlsDom;
    localizeMapControlsDom();
  }, [localizeMapControlsDom]);

  useEffect(() => {
    setCurrentAddress(address);
  }, [address]);

  useEffect(() => {
    let autocomplete;
    let tilesListener;
    let observer;

    const initMap = async () => {
      const { Map, Marker, Geocoder, Autocomplete } = await googleMapsLoader();

      if (!mapInstance.current) {
        mapInstance.current = new Map(mapRef.current, {
          center: resolvedDefaultLocation,
          zoom: 14,
          zoomControl: false,
          streetViewControl: false,
          mapTypeControl: false,
          fullscreenControl: false,
        });

        markerInstance.current = new Marker({
          map: mapInstance.current,
          position: resolvedDefaultLocation
        });

        geocoderInstance.current = new Geocoder();
      } else {
        mapInstance.current.setCenter(resolvedDefaultLocation);
        markerInstance.current.setPosition(resolvedDefaultLocation);
      }

      if (mapInstance.current) {
        tilesListener = mapInstance.current.addListener("tilesloaded", () => localizeRef.current());
      }
      if (mapRef.current) {
        observer = new MutationObserver(() => localizeRef.current());
        observer.observe(mapRef.current, { childList: true, subtree: true });
        localizeRef.current();
      }

      if (!address && resolvedDefaultLocation.lat && resolvedDefaultLocation.lng) {
        try {
          const { results } = await geocoderInstance.current.geocode({
            location: resolvedDefaultLocation,
            language,
          });
          if (results?.[0]) {
            setCurrentAddress(results[0].formatted_address);
          }
        } catch (error) {
          console.error("Reverse geocode failed:", error);
        }
      }

      if (mode === "interactive") {
        autocomplete = new Autocomplete(inputRef.current, {
          fields: ["address_components", "geometry", "formatted_address"],
        });

        autocomplete.addListener("place_changed", () => {
          const place = autocomplete.getPlace();
          if (!place.geometry) return;

          const pos = place.geometry.location;
          markerInstance.current.setPosition(pos);
          mapInstance.current.panTo(pos);

          const location = {};
          place.address_components?.forEach(component => {
            const types = component.types;
            if (types.includes('locality')) location.city = component.long_name;
            if (types.includes('administrative_area_level_1')) location.state = component.short_name;
            if (types.includes('country')) location.country = component.long_name;
          });

          setCurrentAddress(place.formatted_address);
          onLocationSelect({
            lat: pos.lat(),
            lng: pos.lng(),
            address: place.formatted_address,
            ...location
          });
        });

        mapInstance.current.addListener("click", async (e) => {
          const pos = e.latLng;
          markerInstance.current.setPosition(pos);

          try {
            const { results } = await geocoderInstance.current.geocode({ location: pos });
            if (results?.[0]) {
              const fullAddress = results[0].formatted_address;

              const location = {};
              results[0].address_components?.forEach(component => {
                const types = component.types;
                if (types.includes('locality')) location.city = component.long_name;
                if (types.includes('administrative_area_level_1')) location.state = component.short_name;
                if (types.includes('country')) location.country = component.long_name;
              });

              setCurrentAddress(fullAddress);
              onLocationSelect({
                lat: pos.lat(),
                lng: pos.lng(),
                address: fullAddress,
                ...location
              });
            } else {
              onLocationSelect({
                lat: pos.lat(),
                lng: pos.lng(),
                address: "",
              });
            }
          } catch (error) {
            console.error("Reverse geocode failed:", error);
            onLocationSelect({
              lat: pos.lat(),
              lng: pos.lng(),
              address: "",
            });
          }
        });
      }
    };

    initMap();

    return () => {
      if (autocomplete) {
        autocomplete.unbindAll();
      }
      if (tilesListener?.remove) {
        tilesListener.remove();
      }
      if (observer) {
        observer.disconnect();
      }
    };
  }, [resolvedDefaultLocation.lat, resolvedDefaultLocation.lng, mode, language]);

  const handleZoomIn = () => {
    if (!mapInstance.current) return;
    const currentZoom = mapInstance.current.getZoom() ?? 14;
    mapInstance.current.setZoom(currentZoom + 1);
  };

  const handleZoomOut = () => {
    if (!mapInstance.current) return;
    const currentZoom = mapInstance.current.getZoom() ?? 14;
    mapInstance.current.setZoom(Math.max(1, currentZoom - 1));
  };

  const handleRecenter = () => {
    if (!mapInstance.current) return;
    const pos = markerInstance.current?.getPosition?.() || resolvedDefaultLocation;
    mapInstance.current.panTo(pos);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
    }
  };

  const handleInputChange = (e) => {
    setCurrentAddress(e.target.value);
  };

  useEffect(() => {
    if (mode === "interactive" && resolvedDefaultLocation.lat && resolvedDefaultLocation.lng) {
      onLocationSelect({
        lat: resolvedDefaultLocation.lat,
        lng: resolvedDefaultLocation.lng,
        address: currentAddress || "",
      });
    }
  }, [resolvedDefaultLocation.lat, resolvedDefaultLocation.lng, mode]);

  return (
    <div className="space-y-2">
      {mode === "interactive" && (
        <input
          ref={inputRef}
          type="text"
          placeholder={t("map.searchPlaceholder")}
          aria-label={t("map.searchPlaceholder")}
          className="w-full border px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white border-gray-300 rounded-lg"
          onKeyDown={handleKeyDown}
          value={currentAddress}
          onChange={handleInputChange}
        />
      )}
      <div
        role="region"
        aria-label={t("map.mapRegionAria")}
        className="relative w-full h-[350px] rounded-lg border border-[#EBF1FF] shadow-inner overflow-hidden"
      >
        <div ref={mapRef} className="w-full h-full" />

        <div className="absolute bottom-6 end-3 z-10 flex flex-col bg-white rounded-lg shadow-md border border-gray-200 overflow-hidden">
          <button
            type="button"
            onClick={handleZoomIn}
            title={t("map.zoomIn")}
            aria-label={t("map.zoomIn")}
            className="w-9 h-9 flex items-center justify-center text-gray-700 hover:bg-gray-100 border-b border-gray-200 transition-colors cursor-pointer"
          >
            <FaPlus className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            title={t("map.zoomOut")}
            aria-label={t("map.zoomOut")}
            className="w-9 h-9 flex items-center justify-center text-gray-700 hover:bg-gray-100 border-b border-gray-200 transition-colors cursor-pointer"
          >
            <FaMinus className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleRecenter}
            title={t("map.recenter")}
            aria-label={t("map.recenter")}
            className="w-9 h-9 flex items-center justify-center text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
          >
            <FaCrosshairs className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
      {currentAddress && (
        <p className="text-gray-700 text-sm">📍 {currentAddress}</p>
      )}
    </div>
  );
}
