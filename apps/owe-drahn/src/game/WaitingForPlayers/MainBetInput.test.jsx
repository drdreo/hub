import { configureStore } from "@reduxjs/toolkit";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setMainBet } from "../../socket/socket.actions";
import MainBetInput from "./MainBetInput";

vi.mock("../../socket/socket.actions", () => ({
    setMainBet: vi.fn(amount => ({ type: "SEND", amount }))
}));

describe("MainBetInput", () => {
    let store;
    const betFromServer = mainBet => act(() => store.dispatch({ type: "BET", mainBet }));
    const input = () => screen.getByLabelText("Main Bet:");

    beforeEach(() => {
        vi.useFakeTimers();
        store = configureStore({
            reducer: {
                game: (state = { mainBet: 1, players: [{ id: "anna" }] }, action) =>
                    action.type === "BET" ? { ...state, mainBet: action.mainBet } : state,
                socket: (state = { clientId: "anna" }, action) =>
                    action.type === "WATCH" ? { clientId: "spectator" } : state
            }
        });
        render(
            <Provider store={store}>
                <MainBetInput />
            </Provider>
        );
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        vi.clearAllMocks();
    });

    it("sends what the player typed once", () => {
        fireEvent.change(input(), { target: { value: "2" } });
        fireEvent.change(input(), { target: { value: "25" } });
        act(() => vi.advanceTimersByTime(1000));
        expect(setMainBet.mock.calls).toEqual([[25]]);
    });

    it("shows the bet of another player without sending anything back", () => {
        betFromServer(5);
        act(() => vi.advanceTimersByTime(1000));
        expect(input().value).toBe("5");
        expect(setMainBet).not.toHaveBeenCalled();
    });

    it("drops what was typed when another player was faster", () => {
        fireEvent.change(input(), { target: { value: "2" } });
        betFromServer(5);
        act(() => vi.advanceTimersByTime(1000));
        expect(input().value).toBe("5");
        expect(setMainBet).not.toHaveBeenCalled();
    });

    it("sends nothing while the field is empty", () => {
        fireEvent.change(input(), { target: { value: "" } });
        act(() => vi.advanceTimersByTime(1000));
        expect(setMainBet).not.toHaveBeenCalled();
    });

    it("sends nothing after the game started", () => {
        fireEvent.change(input(), { target: { value: "25" } });
        cleanup();
        act(() => vi.advanceTimersByTime(1000));
        expect(setMainBet).not.toHaveBeenCalled();
    });

    it("can only be changed by players", () => {
        expect(input().disabled).toBe(false);
        act(() => store.dispatch({ type: "WATCH" }));
        expect(input().disabled).toBe(true);
    });
});
