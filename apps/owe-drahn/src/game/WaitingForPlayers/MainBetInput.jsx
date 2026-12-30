import { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { setMainBet } from "../../socket/socket.actions";
import "./MainBetInput.scss";

const MainBetInput = () => {
    const dispatch = useDispatch();
    const mainBetFromStore = useSelector(state => state.game.mainBet);
    // The server refuses a bet from spectators
    const isPlayer = useSelector(state =>
        state.game.players.some(({ id }) => id === state.socket.clientId)
    );
    const [localBet, setLocalBet] = useState(mainBetFromStore);
    const sendTimer = useRef(null);

    useEffect(() => () => clearTimeout(sendTimer.current), []);

    useEffect(() => {
        // Only update local if the store value is mathematically different.
        // This prevents "10." being forced to "10" while typing a decimal.
        if (parseFloat(localBet) !== mainBetFromStore) {
            clearTimeout(sendTimer.current);
            setLocalBet(mainBetFromStore);
        }
    }, [mainBetFromStore]); // Remove localBet from dependency to avoid loops

    // Only what this player typed is sent. Sending the old value back when another player changes the bet
    // would make the clients overwrite each other forever.
    const handleMainBetChange = event => {
        const { value } = event.target;
        setLocalBet(value);
        clearTimeout(sendTimer.current);
        sendTimer.current = setTimeout(() => {
            const amount = parseFloat(value);
            if (amount > 0) {
                dispatch(setMainBet(amount));
            }
        }, 500);
    };

    return (
        <div className="main-bet-section">
            <label
                className="main-bet-label"
                htmlFor="main-bet-input">
                Main Bet:
                <input
                    id="main-bet-input"
                    type="number"
                    className="bet-input"
                    min="0.01"
                    step="any"
                    disabled={!isPlayer}
                    value={localBet}
                    onChange={handleMainBetChange}
                />
            </label>
        </div>
    );
};

export default MainBetInput;
