import React, { useState, useEffect, useCallback } from "react";
import styled from "styled-components";
import { MapContainer, TileLayer, Marker, Circle, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { API_BASE_URL } from "../config/api";
import { Loading } from "../components/Loading";
import { faPlane } from "@fortawesome/free-solid-svg-icons";
import AppContainer from "../components/AppContainer";

// Color scheme
const AIRCRAFT_COLOR = "rgb(47, 255, 54)";
const AIRCRAFT_COLOR_SHADOW = "rgba(47, 255, 54, 1)";

// Feature flags
const SHOW_RADIUS_CIRCLE = true; // Set to false to hide the radius circle

// Custom airplane icon function using Font Awesome airplane icon that accepts rotation
const createAircraftIcon = (heading = 0) => {
  const svgString = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${faPlane.icon[0]} ${
    faPlane.icon[1]
  }" width="24" height="24">
      <g transform="rotate(${heading} ${faPlane.icon[0] / 2} ${
    faPlane.icon[1] / 2
  })">
        <path fill="${AIRCRAFT_COLOR}" d="${faPlane.icon[4]}"/>
      </g>
    </svg>
  `;

  return new L.Icon({
    iconUrl: `data:image/svg+xml;base64,${btoa(svgString)}`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    popupAnchor: [0, -12]
  });
};

const MapWrapper = styled.div`
  height: 100%;
  width: 100%;
  overflow: hidden;

  .leaflet-container {
    height: 100%;
    width: 100%;
    background: black;

    .leaflet-tile {
      filter: grayscale(1) brightness(2.3) contrast(10);
    }

    .leaflet-interactive {
      cursor: default;
    }
  }
`;

const InfoBox = styled.div`
  position: absolute;
  font-size: 0.75rem;
  font-weight: 500;
  pointer-events: none;
  z-index: 1000;
  min-width: 100px;
  line-height: 1;
  color: ${AIRCRAFT_COLOR};
  font-family: monospace;
  text-transform: uppercase;
  text-shadow: 0 0.5rem 2rem ${AIRCRAFT_COLOR_SHADOW};
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: flex-start;
`;

const InfoLine = styled.div`
  margin-bottom: 0.25rem;

  &:first-child {
    font-weight: bold;
    font-size: 0.875rem;
    margin-bottom: 0.375rem;
  }
`;

// Custom component to render the radius circle
const RangeCircle = ({ center, radius }) => {
  if (!SHOW_RADIUS_CIRCLE || !center || radius == null) return null;

  // Convert radius to number if it's a string
  const radiusNum = typeof radius === "string" ? parseFloat(radius) : radius;

  // Validate that we have a valid positive number
  if (isNaN(radiusNum) || radiusNum <= 0) return null;

  // Convert nautical miles to meters (1 nm = 1852 meters)
  const radiusInMeters = radiusNum * 1852;

  return (
    <Circle
      center={center}
      radius={radiusInMeters}
      pathOptions={{
        color: AIRCRAFT_COLOR,
        fillColor: AIRCRAFT_COLOR,
        fillOpacity: 0.1,
        weight: 2,
        opacity: 0.5
      }}
    />
  );
};

// Custom component to render airplane info boxes
const AircraftInfoOverlay = ({ aircraft, formatAltitude, formatSpeed }) => {
  const map = useMap();
  const [positions, setPositions] = useState({});

  useEffect(() => {
    const updatePositions = () => {
      // Check if map is loaded and ready
      if (!map || !map.getSize || !map.getSize().x) {
        return;
      }

      const newPositions = {};
      aircraft.forEach((plane, index) => {
        if (plane.lat && plane.lon) {
          try {
            const point = map.latLngToContainerPoint([plane.lat, plane.lon]);
            newPositions[plane.id || index] = point;
          } catch (error) {
            // Map might not be ready yet, skip this update
            console.warn("Map not ready for position calculation:", error);
          }
        }
      });
      setPositions(newPositions);
    };

    // Wait for map to be ready before calculating positions
    const checkMapReady = () => {
      if (map && map.getSize && map.getSize().x > 0) {
        updatePositions();
      } else {
        setTimeout(checkMapReady, 100);
      }
    };

    checkMapReady();

    const handleMapEvents = () => {
      updatePositions();
    };

    map.on("zoom", handleMapEvents);
    map.on("move", handleMapEvents);
    map.on("resize", handleMapEvents);

    return () => {
      map.off("zoom", handleMapEvents);
      map.off("move", handleMapEvents);
      map.off("resize", handleMapEvents);
    };
  }, [map, aircraft]);

  return (
    <>
      {aircraft.map((plane, index) => {
        const key = plane.id || index;
        const position = positions[key];

        if (!position) return null;

        return (
          <InfoBox
            key={key}
            style={{
              left: position.x + 20,
              top: position.y - 7
            }}
          >
            {plane.flight && <InfoLine>{plane.flight}</InfoLine>}
            {plane.type && <InfoLine>{plane.type}</InfoLine>}
            {plane.altitude && (
              <InfoLine>{formatAltitude(plane.altitude)}</InfoLine>
            )}
            {plane.speed && <InfoLine>{formatSpeed(plane.speed)}</InfoLine>}
          </InfoBox>
        );
      })}
    </>
  );
};

const AircraftOverhead = ({ fccApiKey }) => {
  const [aircraft, setAircraft] = useState([]);
  const [loading, setLoading] = useState(true);
  const [location, setLocation] = useState(null);
  const [radius, setRadius] = useState(null); // No default value - only show circle when API provides radius

  const fetchAircraft = useCallback(async () => {
    try {
      if (!fccApiKey) {
        console.error("Missing fccApiKey parameter");
        return;
      }

      const response = await fetch(
        `${API_BASE_URL}/AircraftOverhead/?fccApiKey=${fccApiKey}`
      );

      if (!response.ok) {
        console.error(
          "Failed to fetch aircraft data:",
          response.status,
          response.statusText
        );
        return;
      }

      const data = await response.json();
      setAircraft(data.aircraft || []);
      if (data.metadata && data.metadata.location) {
        setLocation([data.metadata.location.lat, data.metadata.location.lng]);
      }
      if (data.metadata && data.metadata.radius && data.metadata.radius.value) {
        setRadius(data.metadata.radius.value);
      }
    } catch (err) {
      console.error("Error fetching aircraft data:", err);
    } finally {
      setLoading(false);
    }
  }, [fccApiKey]);

  useEffect(() => {
    fetchAircraft();
    const interval = setInterval(fetchAircraft, 5000); // Update every 5 seconds
    return () => clearInterval(interval);
  }, [fetchAircraft]);

  const formatAltitude = (altitude) => {
    if (typeof altitude === "number") {
      if (altitude < 0) return null;
      return `${altitude.toLocaleString()} ft`;
    }
    return "Unknown";
  };

  const formatSpeed = (speed) => {
    if (typeof speed === "number") return `${Math.round(speed)} kts`;
    return "Unknown";
  };

  if (loading) {
    return (
      <AppContainer center>
        <Loading />
      </AppContainer>
    );
  }

  // If we don't have location data yet, use a default location
  const defaultLocation = location || [40.7128, -74.006]; // Default to NYC coordinates

  // Get aircraft with coordinates for map markers
  const aircraftWithCoords = aircraft.filter((plane) => plane.lat && plane.lon);

  return (
    <AppContainer>
      <MapWrapper>
        <MapContainer
          center={defaultLocation}
          zoom={11}
          zoomControl={false}
          scrollWheelZoom={false}
          dragging={false}
          doubleClickZoom={false}
          style={{ height: "100%", width: "100%" }}
          attributionControl={false}
        >
          <TileLayer
            url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"
            opacity={0.1}
          />
          <RangeCircle center={defaultLocation} radius={radius} />
          {aircraftWithCoords.map((plane, index) => (
            <Marker
              key={plane.id || index}
              position={[plane.lat, plane.lon]}
              icon={createAircraftIcon(plane.heading || 0)}
            />
          ))}
          <AircraftInfoOverlay
            aircraft={aircraftWithCoords}
            formatAltitude={formatAltitude}
            formatSpeed={formatSpeed}
          />
        </MapContainer>
      </MapWrapper>
    </AppContainer>
  );
};

export default AircraftOverhead;
