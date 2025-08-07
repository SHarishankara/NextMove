import React, { useState, useEffect, useRef } from "react";
import {Chessboard} from "react-chessboard";
import { Chess } from "chess.js";
import axios from "axios";
import "./App.css";

function parseStockfishEval(line) {
  let cp = null, mate = null;
  const cpMatch = line.match(/score cp (-?\d+)/);
  if (cpMatch) cp = parseInt(cpMatch[1], 10);
  const mateMatch = line.match(/score mate (-?\d+)/);
  if (mateMatch) mate = parseInt(mateMatch[1], 10);
  if (mate !== null) {
    if (mate > 0) return { type: "mate", value: mate, text: `Checkmate in ${mate}` };
    if (mate < 0) return { type: "mate", value: mate, text: `Mated in ${-mate}` };
  }
  if (cp !== null) {
    let whitePct = 50 + Math.max(-50, Math.min(50, cp / 10)); 
whitePct = Math.max(0, Math.min(100, whitePct)); // ensure within [0, 100]
let blackPct = 100 - whitePct;

return {
  type: "cp",
  value: cp,
  text: `White: ${Math.round(whitePct)}% | Black: ${Math.round(blackPct)}%`
  
    };
  }
  return null;
}

function getArrowSquares(move) {
  if (!move || move.length < 4) return null;
  return [move.substring(0, 2), move.substring(2, 4)];
}

function NextMove() {
  const [game, setGame] = useState(() => new Chess());
  const [fen, setFen] = useState("start");
  const [bestMove, setBestMove] = useState(null);
  const [evaluation, setEvaluation] = useState(null);
  const [twoPlayer, setTwoPlayer] = useState(false);
  const [stockfishReady, setStockfishReady] = useState(false);
  const stockfishRef = useRef(null);

  useEffect(() => {
    const stockfish = new window.Worker(`${process.env.PUBLIC_URL || ""}/stockfish.js`);
    stockfishRef.current = stockfish;
    stockfish.postMessage("uci");
    stockfish.onmessage = (event) => {
      if (typeof event.data === "string" && event.data.indexOf("uciok") !== -1) {
        setStockfishReady(true);
      }
    };
    return () => stockfish.terminate();
  }, []);

  useEffect(() => {
    if (twoPlayer || !stockfishReady) {
      setBestMove(null);
      setEvaluation(null);
      return;
    }
    evaluateWithStockfish(fen);
    
  }, [fen, twoPlayer, stockfishReady]);

  function evaluateWithStockfish(fenStr) {
    let lastEval = null;
    const sf = stockfishRef.current;

    function handleMessage(event) {
      const line = event.data;
      if (typeof line !== "string") return;
      if (line.startsWith("info")) {
        const evalData = parseStockfishEval(line);
        if (evalData) lastEval = evalData;
      }
      if (line.startsWith("bestmove")) {
        const move = line.split(" ")[1];
        setBestMove(move);
        setEvaluation(lastEval ? lastEval.text : "...");
        sf.removeEventListener("message", handleMessage);
      }
    }
    sf.addEventListener("message", handleMessage);
    sf.postMessage("ucinewgame");
    sf.postMessage("position fen " + fenStr);
    sf.postMessage("go depth 15");
  }

  const onPieceDrop = async (sourceSquare, targetSquare) => {
    const move = game.move({ from: sourceSquare, to: targetSquare, promotion: "q" });
    if (move) {
      const newFen = game.fen();
      setFen(newFen);
      setGame(game);
      try {
      await axios.post("http://localhost:5000/api/save-move", {
        move: `${sourceSquare}${targetSquare}`,
        fen: newFen
      });
    } catch (error) {
      console.error("Error saving move:", error);
    }
      return true;
    }
    return false;
  };

  function handleToggle() {
    setTwoPlayer((val) => !val);
  }

  const arrows = bestMove ? [getArrowSquares(bestMove)] : [];

  return (
    <div className="container">
      <div className="header">
        <h1>NextMove App</h1>
        <button className="toggle-btn" onClick={handleToggle}>
          {twoPlayer ? "Enable Engine Suggestions" : "Two-player Mode"}
        </button>
      </div>
      <Chessboard
        position={fen}
        onPieceDrop={onPieceDrop}
        boardWidth={500}
        arePiecesDraggable={true}
        customArrows={(!twoPlayer && arrows[0]) ? [{ fromSquare: arrows[0][0], toSquare: arrows[0][1], color: "green" }] : []}
      />
      <div className="info-panel">
      {!twoPlayer && game.history().length > 0 && (
    <>
      <div className="info-row">
        <strong>Best Move:</strong> {bestMove || "Calculating..."}
      </div>
      <div className="info-row">
        <strong>Evaluation:</strong> {evaluation || "Calculating..."}
      </div>
    </>
  )}
  {!twoPlayer && game.history().length === 0 && (
    <div className="info-row">
      <em>Waiting for first move...</em>
    </div>
  )}
  {twoPlayer && (
    <div className="info-row">
      <em>Two-player mode enabled.</em>
    </div>
  )}
    </div>

  </div>
  );
}


export default NextMove;
